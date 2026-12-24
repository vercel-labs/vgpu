import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { buildModel, cabins, centre, radius } from './model';
import { brightness, createScene, exposure, patterns, rest } from './scene';
import { createWheel } from './wheel';

it('strings more than 700 bulbs, all of them lights, and hangs every cabin the same way', () => {
  const { parts, bulbs, meshes } = buildModel();
  expect(bulbs.length).toBeGreaterThan(700);
  for (const { id, emission } of bulbs) expect(parts[id]!.emission).toEqual(emission);
  expect(new Set(bulbs.map((b) => b.id)).size).toBe(bulbs.length);
  for (let c = 0; c < cabins; c++) expect(parts.filter((p) => p.cabin === c)).toHaveLength(9);
  for (const part of parts) if (part.maps) expect(meshes[part.mesh]!.uvs).toBeDefined();
});

it('keeps every pattern between off and full, and steady lights steady', () => {
  const { bulbs } = buildModel();
  for (const pattern of patterns)
    for (const seconds of [0, 0.7, 13.2]) {
      const levels = bulbs.map((b) => brightness(b, pattern, seconds));
      expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...levels)).toBeLessThanOrEqual(1);
      bulbs.forEach((b, i) => {
        if (b.kind === 'steady' || pattern === 'Steady') expect(levels[i]).toBe(1);
      });
    }
});

it('swings the cabins when the wheel is pushed, and settles again', () => {
  const wheel = createWheel({ turn: 0 });
  for (let i = 0; i < 120; i++) wheel.step(1 / 60);
  expect(Math.abs(wheel.pose.sway)).toBeLessThan(0.01);
  let most = 0;
  for (let i = 0; i < 30; i++) {
    wheel.push(0.03);
    wheel.step(1 / 60);
    most = Math.max(most, Math.abs(wheel.pose.sway));
  }
  expect(most).toBeGreaterThan(0.05);
  wheel.release();
  wheel.speed = 0;
  wheel.pattern = 'Steady';
  let busy = true,
    steps = 0;
  for (; busy && steps < 3600; steps++) busy = wheel.step(1 / 60);
  expect(busy).toBe(false);
  expect(wheel.pose.sway).toBe(0);
  // The page asks with no time passed before it draws again, so a new speed must count at once.
  wheel.speed = 0.3;
  expect(wheel.step(0)).toBe(true);
});

it('keeps a flick that is over before the next frame', () => {
  const wheel = createWheel({ turn: 0 }, { speed: 0 });
  wheel.push(0.05);
  wheel.push(0.03);
  wheel.release();
  expect(wheel.step(1 / 60)).toBe(true);
  expect(wheel.pose.turn).toBeCloseTo(0.08, 6);
  wheel.step(1 / 60);
  expect(wheel.pose.turn).toBeGreaterThan(0.08);
});

it('mirrors the wheel in the wet ground and follows it as it turns', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    const size: [number, number] = [320, 180];
    const out = target(gpu, { size, format: 'rgba8unorm' });
    const view = await createScene(gpu, size, { maps: 256 });
    const shoot = async (turn: number) => {
      view.pose({ ...rest, turn, pattern: 'Steady' });
      for (let i = 0; i < 16; i++) {
        frame(gpu, (f) => view.encode(f, out, exposure, i === 15));
        if (i % 8 === 7) await gpu.settled();
      }
      return new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
    };
    const mean = (image: Uint8Array, x0: number, y0: number, x1: number, y1: number) => {
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let k = 0; k < 3; k++) sum += image[4 * (y * size[0] + x) + k]!;
      return sum / (3 * (x1 - x0) * (y1 - y0));
    };
    const first = await shoot(rest.turn);
    const dark = mean(first, 250, 160, 315, 178);
    expect(mean(first, 110, 135, 190, 172), 'mirror image').toBeGreaterThan(2 * dark);
    // An eighth of a turn between two spokes: pink takes the place of blue.
    const second = await shoot(rest.turn + (2 * Math.PI) / cabins);
    let changed = 0;
    for (let i = 0; i < first.length; i++) changed += Math.abs(first[i]! - second[i]!);
    expect(changed / first.length).toBeGreaterThan(0.6);
    expect(centre[1] - radius).toBeGreaterThan(0.13);
    view.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);
