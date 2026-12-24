import { compute, frame, init, texture } from 'vgpu/node';
import { expect, it, type TestContext } from 'vitest';
import type { Gpu } from 'vgpu';
import fillShader from './fill.wgsl';
import { lampReference } from './reference';
import { createVolumeLighting, volumeLightingBoxValue, volumeLightingSunCpu } from './volume-lighting';

async function withGpu(ctx: TestContext, run: (gpu: Gpu) => Promise<void>) {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try { await run(gpu); } finally { gpu.dispose(); }
}
type V3 = [number, number, number];
const origin: V3 = [-1, 0.5, 2], extent: V3 = [2, 3, 1.6], size: V3 = [20, 30, 16];
const world = (q: V3) => q.map((v, i) => origin[i]! + ((v + 0.5) / size[i]!) * extent[i]!) as V3;
const balls = { a: [0.3, 0.2, 0.5, 0.13], b: [0.7, 0.62, 0.4, 0.09], colourA: [4, 1, 0.2], colourB: [1, 2, 5] };
const glow = (q: V3) => [0, 1, 2].map((c) => {
  const p = q.map((v, i) => (v + 0.5) / size[i]!);
  const inside = (ball: number[]) => (Math.hypot(...p.map((v, i) => v - ball[i]!)) < ball[3]! ? 1 : 0);
  return balls.colourA[c]! * inside(balls.a) + balls.colourB[c]! * inside(balls.b);
}) as V3;

async function light(gpu: Gpu, fog: number, dark: boolean, options: object) {
  const medium = texture(gpu, { kind: '3d', size, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const off = [0, 0, 0];
  compute(gpu, fillShader, { set: { medium, fill: { ...balls, ...(dark ? { colourA: off, colourB: off } : {}), fog, pad: 0 } } }).dispatch(5, 8, 4);
  const lighting = await createVolumeLighting(gpu, { medium, origin, extent, size, ...options });
  frame(gpu, (f) => lighting.encode(f));
  const texels = await lighting.light.readFloats({ mipLevel: 0, region: 'all' });
  const lamp = new Float32Array(await lighting.lamp.read());
  return { lighting, lamp, at: (q: V3) => texels.slice(4 * (q[0] + size[0] * (q[1] + size[1] * q[2])), 4 * (q[0] + size[0] * (q[1] + size[1] * q[2])) + 4) };
}

it('stands one lamp in the middle of the glow, with all its power', (ctx) => withGpu(ctx, async (gpu) => {
  const { lamp } = await light(gpu, 0, false, {});
  const expected = lampReference(size, origin, extent, glow);
  expected.position.forEach((v, i) => expect(Math.abs(lamp[i]! - v)).toBeLessThan(0.002));
  expect(Math.abs(lamp[3]! - expected.radius)).toBeLessThan(0.002);
  expected.power.forEach((v, i) => expect(Math.abs(lamp[4 + i]! / v - 1)).toBeLessThan(0.002));
  const dark = (await light(gpu, 1, true, {})).lamp;
  expect([...dark.slice(0, 3)]).toEqual(origin.map((v, i) => expect.closeTo(v + 0.5 * extent[i]!, 4)));
  expect([...dark.slice(4, 7)]).toEqual([0, 0, 0]);
}), 120_000);

it('spreads a lamp’s light by distance and dims it by the fog between', (ctx) => withGpu(ctx, async (gpu) => {
  const fog = 0.8;
  const lamp = lampReference(size, origin, extent, glow);
  const clear = await light(gpu, 0, false, {}), foggy = await light(gpu, fog, false, { steps: 32 });
  for (const q of [[2, 3, 8], [17, 27, 3], [10, 25, 12], [18, 2, 14]] as V3[]) {
    const d = Math.hypot(...world(q).map((v, i) => v - lamp.position[i]!));
    lamp.power.forEach((power, c) => {
      const open = power / (4 * Math.PI * (d * d + lamp.radius ** 2));
      expect(Math.abs(clear.at(q)[c]! / open - 1)).toBeLessThan(0.01);
      expect(Math.abs(foggy.at(q)[c]! / (open * Math.exp(-fog * Math.max(0, d - 0.7 * lamp.radius))) - 1)).toBeLessThan(0.02);
    });
  }
}), 120_000);

it('measures the gas towards the sun to the edge of the box, and shuts out the sky', (ctx) => withGpu(ctx, async (gpu) => {
  const sun = [0.6, 0.64, 0.48] as V3, fog = 1.3;
  const { at, lighting } = await light(gpu, fog, true, { sunDirection: sun, sky: [1, 2, 3], steps: 24 });
  const path = (q: V3, reach = Infinity) => Math.min(reach, ...world(q).map((v, i) => (origin[i]! + extent[i]! - v) / sun[i]!));
  for (const q of [[1, 1, 1], [10, 15, 8], [19, 4, 3], [5, 29, 10]] as V3[]) {
    expect(Math.abs(at(q)[3]! / (fog * path(q)) - 1)).toBeLessThan(0.01);
  }
  const low = at([10, 1, 8]), high = at([10, 29, 8]);
  expect(high[0]).toBeGreaterThan(0.75);
  expect(low[0]).toBeLessThan(0.4 * high[0]!);
  expect(low[2]! / low[0]!).toBeCloseTo(3, 1);
  lighting.set({ sunReach: 0.4 });
  frame(gpu, (f) => lighting.encode(f));
  const near = await lighting.light.readFloats({ mipLevel: 0, region: { origin: [1, 1, 1], size: [1, 1, 1] } });
  expect(Math.abs(near[3]! / (fog * 0.4) - 1)).toBeLessThan(0.01);
}), 120_000);

it('keeps all sunlight in clear gas, less in thick, and names a bad option', () => {
  // Averaged over every direction, unshaded, the octaves add up to their energies over 4 pi.
  let sum = 0;
  for (let i = 0; i < 2000; i++) sum += volumeLightingSunCpu(0, -1 + (i + 0.5) / 1000) / 1000 / 2;
  expect(sum * 4 * Math.PI).toBeCloseTo(1 + 0.45 + 0.45 ** 2 + 0.45 ** 3, 2);
  expect(volumeLightingSunCpu(4, 0.5)).toBeLessThan(0.3 * volumeLightingSunCpu(0, 0.5));
  expect(volumeLightingSunCpu(0, 1)).toBeGreaterThan(2 * volumeLightingSunCpu(0, 0));
  expect(() => volumeLightingBoxValue({ origin, extent, size, sunDirection: [0, 0, 0] })).toThrow('sunDirection');
  expect(() => volumeLightingBoxValue({ origin, extent, size, steps: 2 })).toThrow('steps');
  expect(() => volumeLightingBoxValue({ origin, extent: [1, 0, 1], size })).toThrow('extent');
});
