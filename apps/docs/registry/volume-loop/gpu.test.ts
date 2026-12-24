import { compute, frame, init, storage, texture } from 'vgpu/node';
import { expect, it, type TestContext } from 'vitest';
import type { Gpu } from 'vgpu';
import ballShader from './ball.wgsl';
import probeShader from './probe.wgsl';
import { createVolumeLoop, volumeLoopValue, type VolumeLoop } from './volume-loop';

async function withGpu(ctx: TestContext, run: (gpu: Gpu) => Promise<void>) {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try { await run(gpu); } finally { gpu.dispose(); }
}
type V3 = [number, number, number];
const all = { mipLevel: 0, region: 'all' } as const;
function stage(gpu: Gpu, size: V3) {
  const volume = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding', 'copy_src'] });
  const paint = compute(gpu, ballShader, { set: { volume } });
  return { volume, paint: (center: V3, radius: number, colour: [number, number, number, number]) => { paint.set({ ball: { center, radius, colour } }); paint.dispatch(...(size.map((n) => Math.ceil(n / 4)) as V3)); } };
}
async function read(gpu: Gpu, loop: VolumeLoop, time: number, start: V3, along: V3, motion: V3 = [0, 0, 0]) {
  const results = storage(gpu, 1024, 'read-write');
  compute(gpu, probeShader, { set: { loop_: loop.value, recording: loop.recording, samp: loop.sampler, results, probe: { start, time, along, pad: 0, motion, pad2: 0 } } }).dispatch(1);
  return new Float32Array(await results.read());
}

it('stacks frames within the device’s limits', () => {
  expect(volumeLoopValue({ size: [128, 88, 56], frames: 40, seconds: 80 })).toMatchObject({ atlas: [128, 176, 1120], stack: 20 });
  expect(volumeLoopValue({ size: [16, 16, 16], frames: 10, seconds: 1 })).toMatchObject({ atlas: [16, 16, 160], stack: 10 });
  expect(() => volumeLoopValue({ size: [64, 512, 512], frames: 40, seconds: 1 })).toThrow('frames');
  expect(() => volumeLoopValue({ size: [64, 64, 3], frames: 4, seconds: 1 })).toThrow('size[2]');
  expect(() => volumeLoopValue({ size: [64, 64, 64], frames: 4, seconds: 0 })).toThrow('seconds');
});

it('keeps every take, and lays the last ones over the first', (ctx) => withGpu(ctx, async (gpu) => {
  // Rows and stacks both: 200 cells of depth hold 10 frames a row of the usual 2048, so 14 make two rows of 7.
  const size: V3 = [8, 8, 200], frames = 14, overlap = 5;
  const { volume, paint } = stage(gpu, size);
  const sweep = { from: [0, 0, 0] as V3, to: [1, 0, 0] as V3, fade: 0.5 };
  const loop = await createVolumeLoop(gpu, { size, frames, overlap, seconds: 7, sweep });
  expect(loop.value.atlas).toEqual([8, 16, 1400]);
  const level = (k: number) => 0.04 * k + 0.1;
  for (let k = 0; k < loop.takes; k++) {
    paint([0.5, 0.5, 0.5], 1e4, [level(k), k % 2, 0, 1]);
    frame(gpu, (f) => loop.record(f, volume));
    expect(loop.taken).toBe(k + 1);
  }
  expect(loop.ready).toBe(true);
  expect(() => frame(gpu, (f) => loop.record(f, volume))).toThrow('complete');
  const texels = await loop.recording.readFloats(all), [w, h] = loop.value.atlas;
  const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  for (let slot = 0; slot < frames; slot++) for (const x of [0, 3, 7]) for (const z of [0, 199]) {
    const q = [x, 2 + 8 * Math.floor(slot / 7), z + 200 * (slot % 7)] as const;
    const red = texels[4 * (q[0] + w * (q[1] + h * q[2]))]!;
    const first = slot < overlap ? smooth((slot / overlap - ((x + 0.5) / 8) * 0.5) / 0.5) : 1;
    expect(Math.abs(red - (first * level(slot) + (1 - first) * level(slot + frames))), `slot ${slot}, x ${x}`).toBeLessThan(0.006);
  }
  // Frame 0 is the take that follows the last frame, so the end leads into the beginning.
  const end = await read(gpu, loop, 7 * (13 / 14), [0, 0.5, 0.5], [1, 0, 0]), begin = await read(gpu, loop, 7, [0, 0.5, 0.5], [1, 0, 0]);
  expect(begin[4 * 20]! - end[4 * 20]!).toBeCloseTo(0.04, 2);
  // Halfway between them is half of each.
  const between = await read(gpu, loop, 7 * (13.5 / 14), [0, 0.5, 0.5], [1, 0, 0]);
  expect(between[4 * 20]!).toBeCloseTo((begin[4 * 20]! + end[4 * 20]!) / 2, 2);
  // Nothing leaks in from the frame stacked above or below, right up to the walls.
  const wall = await read(gpu, loop, 7 * (8 / 14) + 1e-4, [0.5, 0.5, -0.02], [0, 0, 1.04]);
  for (let i = 0; i < 64; i++) expect(Math.abs(wall[4 * i]! - level(8)), `depth ${i}`).toBeLessThan(0.006);
  loop.reset();
  expect(loop.taken).toBe(0);
  loop.dispose();
  expect(() => loop.reset()).toThrow('dispose');
}), 120_000);

it('carries a moving thing smoothly between frames, across the seam too', (ctx) => withGpu(ctx, async (gpu) => {
  // A ball that crosses the volume at a steady pace, over and over, in 8 frames.
  const size: V3 = [48, 24, 24], frames = 8, seconds = 4, speed = 0.09;
  const { volume, paint } = stage(gpu, size);
  const loop = await createVolumeLoop(gpu, { size, frames, overlap: 1, seconds });
  const place = (time: number) => 0.3 + speed * (time < seconds ? time : time - seconds);
  for (let k = 0; k < loop.takes; k++) {
    paint([place(k * loop.interval), 0.5, 0.5], 0.07, [1, 0.5, 0, 1]);
    frame(gpu, (f) => loop.record(f, volume));
  }
  const peak = async (time: number, motion: V3) => {
    const line = await read(gpu, loop, time, [0, 0.5, 0.5], [1, 0, 0], motion);
    let mass = 0, middle = 0, top = 0;
    for (let i = 0; i < 64; i++) { const v = line[4 * i]!; mass += v; middle += (v * (i + 0.5)) / 64; top = Math.max(top, v); }
    return { middle: middle / mass, top };
  };
  for (const time of [0.25, 1.1, 2.75, 4.35, 401.6]) {
    const glide = await peak(time, [speed, 0, 0]);
    expect(Math.abs(glide.middle - place(time % seconds)), `at ${time} s`).toBeLessThan(0.004);
    expect(glide.top).toBeGreaterThan(0.93 * (await peak(Math.round(time / 0.5) * 0.5, [0, 0, 0])).top);
  }
  // Without the motion the ball is only faded from one place to the next, and dims on the way.
  expect((await peak(0.25, [0, 0, 0])).top).toBeLessThan((await peak(0.25, [speed, 0, 0])).top);
  loop.dispose();
}), 120_000);

it('names a bad option', (ctx) => withGpu(ctx, async (gpu) => {
  const good = { size: [16, 16, 16] as V3, frames: 4, seconds: 1 };
  await expect(createVolumeLoop(gpu, { ...good, overlap: 5 })).rejects.toThrow('overlap');
  await expect(createVolumeLoop(gpu, { ...good, sweep: { from: [0, 0, 0], to: [1, 0, 0], fade: 0 } })).rejects.toThrow('sweep.fade');
}));
