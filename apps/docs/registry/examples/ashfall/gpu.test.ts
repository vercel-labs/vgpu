import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { ashfallCamera, ASHFALL_VIEW, createAshfall } from './scene';
import { coneField, LAND_CELLS } from './terrain';

// CI selection probe only: this draft intentionally changes no test behavior.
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
    const scene = await createAshfall(gpu, output, { cell: 48 });
    const draw = async (steps: number) => {
      for (let i = 1; i <= steps; i++) frame(gpu, (f) => { scene.step(f, 0.25); if (i === steps) scene.encode(f, output, i / 4); });
      return output.color.read({ mipLevel: 0, region: 'all' });
    };
    const before = await draw(1), after = await draw(110);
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
}, 120_000); // carving the mountain and raising the ash takes a software renderer most of a minute
