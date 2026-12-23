import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { lettering } from './lettering';
import { buildModel, pivot, reach, spindle } from './model';
import { createPlayer, speeds } from './player';
import { armAngle, createScene, exposure, leadIn, playing, runOut } from './scene';

it('puts the needle where the arm angle says, from the first groove to the last', () => {
  for (const radius of [leadIn, 1, runOut]) {
    const a = armAngle(radius);
    const x = pivot[0] + reach * Math.sin(a) - spindle[0],
      z = pivot[2] + reach * Math.cos(a) - spindle[2];
    expect(Math.hypot(x, z)).toBeCloseTo(radius, 6);
  }
  expect(armAngle(runOut)).toBeLessThan(armAngle(leadIn));
  expect(armAngle(leadIn)).toBeLessThan(0);
});

it('lifts, swings, then lowers the arm, and brings the platter up to speed', () => {
  const player = createPlayer();
  expect(player.step(1 / 60)).toBe(false);
  player.toggle();
  let swungLow = false,
    seconds = 0;
  for (; seconds < 8; seconds += 1 / 60) {
    const { arm } = player.pose;
    player.step(1 / 60);
    if (Math.abs(player.pose.arm - arm) > 0.001 && player.pose.lift < 1) swungLow = true;
  }
  expect(swungLow).toBe(false);
  expect(player.pose.lift).toBe(0);
  expect(player.pose.arm).toBeCloseTo(armAngle(leadIn), 1);
  const from = player.pose.turn;
  for (let i = 0; i < 60; i++) player.step(1 / 60);
  expect(from - player.pose.turn).toBeCloseTo(speeds['33'], 2);
  player.push(0.4);
  const held = player.pose.turn;
  player.step(1 / 60);
  expect(player.pose.turn).toBeCloseTo(held + 0.4, 6);
  player.release();
  player.toggle();
  let busy = true;
  for (let i = 0; i < 1200 && busy; i++) busy = player.step(1 / 60);
  expect(busy).toBe(false);
  expect(player.pose.arm).toBe(0);
});

it('keeps a flick that is over before the next frame', () => {
  const player = createPlayer();
  const { turn } = player.pose;
  player.push(0.2);
  player.push(0.1);
  player.release();
  expect(player.step(1 / 60)).toBe(true);
  expect(player.pose.turn - turn).toBeCloseTo(0.3, 6);
  // It spins on with that swing, then comes to rest.
  player.step(1 / 60);
  expect(player.pose.turn - turn).toBeGreaterThan(0.35);
  for (let i = 0; i < 600; i++) player.step(1 / 60);
  expect(player.step(1 / 60)).toBe(false);
});

it('only uses letters it can draw, and builds every part it names', () => {
  expect(lettering([{ text: 'SIDE A', at: [0.5, 0.5], height: 0.1 }]).length % 4).toBe(0);
  expect(() => lettering([{ text: 'Z', at: [0, 0], height: 1 }])).toThrow(/glyph/);
  const { meshes, parts } = buildModel();
  for (const part of parts) {
    expect(meshes[part.mesh], part.name).toBeDefined();
    if (part.maps || part.brushed) expect(meshes[part.mesh]!.uvs).toBeDefined();
  }
  for (const name of ['33', '45', 'power', 'label', 'needle']) expect(parts.some((p) => p.name === name)).toBe(true);
  expect(new Set(parts.map((p) => p.group))).toEqual(new Set(['record', 'platter', 'arm', 'room', undefined]));
});

it('keeps the table clean while the record spins, and turns the label', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    const size: [number, number] = [288, 162];
    const out = target(gpu, { size, format: 'rgba8unorm' });
    const view = await createScene(gpu, size, { maps: 256 });
    const shoot = async (count: number, spin: number) => {
      for (let i = 0; i < count; i++) {
        if (spin) turn -= spin;
        view.pose({ ...playing, turn });
        frame(gpu, (f) => view.encode(f, out, exposure));
        if (i % 8 === 7) await gpu.settled();
      }
      return new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
    };
    let turn = playing.turn;
    const still = await shoot(20, 0);
    const spinning = await shoot(24, speeds['33'] / 60);
    expect(view.tracer.samples).toBe(0);
    // Mean difference over a rectangle, in display levels.
    const change = (x0: number, y0: number, x1: number, y1: number) => {
      let sum = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) sum += Math.abs(still[4 * (y * size[0] + x) + 1]! - spinning[4 * (y * size[0] + x) + 1]!);
      return sum / ((x1 - x0) * (y1 - y0));
    };
    expect(change(113, 3, 217, 25), 'table').toBeLessThan(2);
    // 24 frames at 33 1/3 are a fifth of a turn: the printed sun is somewhere else now.
    expect(change(135, 54, 163, 72), 'label').toBeGreaterThan(6);
    view.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);
