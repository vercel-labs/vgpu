import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { breakableRodsPlan } from '../../breakable-rods/breakable-rods';
import { stagModel } from './model';
import { createBurningStag, stagCamera, STAG_VIEW } from './scene';

it('stands on the sand with every branch tied in', () => {
  const { path, counts, positions, looks, pieces } = stagModel();
  expect(looks.length).toBe(positions.length / 3);
  expect([...positions, ...looks].every(Number.isFinite)).toBe(true);
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < positions.length; i += 3) { low = Math.min(low, positions[i]!); high = Math.max(high, positions[i]!); }
  expect(low).toBeGreaterThan(-0.05);
  expect(high).toBeGreaterThan(2.6);
  expect(Math.max(...counts.map((_, i) => pieces[i]!)) >> 2).toBeLessThan(path.length / 4);
  expect(breakableRodsPlan(path, counts).loose).toBe(0);
});

it('keeps the whole stag in view on wide and tall screens', () => {
  for (const size of [[1600, 900], [390, 844]]) {
    const camera = stagCamera(size, STAG_VIEW, 0);
    for (const point of [[-0.85, 0, 0.2], [1.2, 1.7, 0], [0.6, 2.79, 0.4]]) {
      const d = point.map((v, i) => v - camera.eye[i]!), dot = (a: readonly number[]) => a.reduce((s, v, i) => s + v * d[i]!, 0);
      expect(Math.abs((dot(camera.right) * camera.focal) / camera.aspect / dot(camera.forward))).toBeLessThan(0.98);
      expect(Math.abs((dot(camera.up) * camera.focal) / dot(camera.forward))).toBeLessThan(0.98);
    }
  }
});

it('burns from the feet up, shows in the sand, and can be lit again', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160, 90], format: 'rgba8unorm' });
    const scene = await createBurningStag(gpu, output, { cell: 0.07 });
    const starts = await scene.places();
    const run = async (steps: number) => {
      for (let i = 1; i <= steps; i++) {
        frame(gpu, (f) => { scene.step(f, 1 / 30); if (i === steps) scene.encode(f, output, 1); });
        if (i % 10 === 0) await gpu.settled();
      }
      const state = await scene.spread.state.readFloats({ mipLevel: 0, region: 'all' });
      const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
      const warm = (y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < 160; x++) { const i = 4 * (y * 160 + x); if (pixels[i]! > 150 && pixels[i]! > 1.6 * pixels[i + 2]!) n++; } return n; };
      let low = 0, lows = 0, top = 0, tops = 0;
      for (let i = 0; i < scene.spread.count; i++) {
        const y = starts[4 * i + 1]!, burnt = 1 - state[4 * i + 1]!;
        if (y < 0.5) { low += burnt; lows++; } else if (y > 1.9) { top += burnt; tops++; }
      }
      // The brightest red in the sand close by, where firelight alone stays under 140 and the flames' mirror image is over 200.
      let mirror = 0;
      for (let i = 4 * 160 * 80; i < pixels.length; i += 4) mirror = Math.max(mirror, pixels[i]!);
      return { legs: low / lows, antlers: top / tops, flames: warm(0, 60), sand: warm(70, 90), mirror };
    };
    const first = await run(1);
    const later = await run(190);
    expect(later.legs).toBeGreaterThan(0.1);
    expect(later.legs).toBeGreaterThan(3 * later.antlers);
    // The sunset is orange too, so count what the fire adds.
    expect(later.flames - first.flames).toBeGreaterThan(200);
    expect(later.sand - first.sand).toBeGreaterThan(25);
    expect(later.mirror).toBeGreaterThan(175);
    scene.relight();
    const fresh = await run(2);
    expect(fresh.legs).toBeLessThan(0.01);
    expect(scene.time).toBeCloseTo(2 / 30, 6);
    // Wood that burns through in a few seconds: the legs give way and all of it comes down.
    scene.spread.set({ burnTime: 1.2 });
    await run(440);
    const fallen = await scene.places();
    const height = (p: Float32Array) => { let sum = 0; for (let i = 1; i < p.length; i += 4) sum += p[i]!; return sum / (p.length / 4); };
    expect(height(starts)).toBeGreaterThan(0.9);
    expect(height(fallen)).toBeLessThan(0.45);
    expect(Math.min(...fallen.filter((_, i) => i % 4 === 1))).toBeGreaterThan(-0.06);
    // As the page does it: in the middle of a frame, between a step of the old fire and one of the new.
    frame(gpu, (f) => { scene.step(f, 1 / 30); scene.relight(); scene.step(f, 1 / 30); });
    scene.spread.set({ burnTime: 30 });
    await run(20);
    expect(height(await scene.places())).toBeCloseTo(height(starts), 6);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 240_000);
