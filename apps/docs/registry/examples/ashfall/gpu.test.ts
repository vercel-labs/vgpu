import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { ashfallCamera, ASHFALL_VIEW, createAshfall } from './scene';
import { coneField, LAND_CELLS } from './terrain';

it('starts from a cone with a crater in it', () => {
  const field = coneField();
  const metres = (x: number, z: number) => field[4 * ((LAND_CELLS / 2 + Math.round(z / 12)) * LAND_CELLS + LAND_CELLS / 2 + Math.round(x / 12))]! * 12;
  const rim = Math.max(...Array.from({ length: 24 }, (_, i) => metres(120 * Math.cos(i), 120 * Math.sin(i))));
  expect(rim).toBeGreaterThan(metres(0, 0) + 60);
  expect(rim).toBeGreaterThan(1150);
  expect(metres(2000, 0)).toBeLessThan(700);
});

it('looks at the column from outside its box, level with the horizon', () => {
  for (const size of [[1600, 900], [390, 844]]) {
    const { eye, right, up, forward } = ashfallCamera(size, ASHFALL_VIEW, 0);
    expect(Math.hypot(eye[0], eye[2])).toBeGreaterThan(3000);
    const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
    for (const [a, b] of [[right, up], [up, forward], [forward, right]] as const) expect(Math.abs(dot(a, b))).toBeLessThan(1e-9);
    expect(up[1]).toBeGreaterThan(0.9);
  }
});

it('raises a column that is lit from the right and darker than the sky on its left', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160, 90], format: 'rgba8unorm' });
    const scene = await createAshfall(gpu, output, { cell: 64, recordCell: 64, length: { frames: 8, overlap: 4, seconds: 16, rise: 26 } });
    const shot = async (time: number) => {
      frame(gpu, (f) => scene.encode(f, output, time));
      return output.color.read({ mipLevel: 0, region: 'all' });
    };
    const before = await shot(0);
    expect(scene.ready).toBe(false);
    // With nothing recorded yet, the summit stands in the sun.
    const summit = (pixels: Uint8Array) => { let sum = 0; for (let y = 58; y < 64; y++) for (let x = 58; x < 70; x++) sum += pixels[4 * (y * 160 + x)]!; return sum / 72; };
    const bare = summit(before);
    // About 143; 112 when an empty recording is taken for solid ash.
    expect(bare).toBeGreaterThan(127);
    let seen = 0;
    while (!scene.loop.ready) {
      frame(gpu, (f) => scene.bake(f, 6));
      await gpu.settled();
      expect(scene.progress).toBeGreaterThan(seen);
      seen = scene.progress;
    }
    expect(seen).toBeCloseTo(1, 9);
    scene.settle();
    expect(scene.ready).toBe(true);
    const after = await shot(6);
    // The end of the loop leads into its beginning: across the seam the picture changes no more than elsewhere.
    const change = async (time: number) => { const [a, b] = [await shot(time), await shot(time + 0.5)]; return a.reduce((s, v, i) => s + Math.abs(v - b[i]!), 0) / a.length; };
    const usual = (await change(4.25) + await change(8.25) + await change(12.25)) / 3;
    expect(await change(15.75)).toBeLessThan(1.4 * usual);
    expect(usual).toBeGreaterThan(0.05);
    // The pixels the ash covers, and how bright its left and right edges are.
    let covered = 0, left = 0, right = 0, rows = 0;
    for (let y = 8; y < 52; y++) {
      const inside = Array.from({ length: 160 }, (_, x) => x).filter((x) => [0, 1, 2].some((c) => Math.abs(after[4 * (y * 160 + x) + c]! - before[4 * (y * 160 + x) + c]!) > 14));
      covered += inside.length;
      if (inside.length < 9) continue;
      const red = (x: number) => after[4 * (y * 160 + x)]!;
      for (let k = 1; k < 4; k++) { left += red(inside[k]!); right += red(inside[inside.length - 1 - k]!); }
      rows++;
    }
    expect(covered).toBeGreaterThan(350);
    expect(rows).toBeGreaterThan(15);
    expect(right).toBeGreaterThan(1.1 * left);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 300_000); // carving the mountain and baking the eruption takes a software renderer about a minute
