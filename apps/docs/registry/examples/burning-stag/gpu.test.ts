import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { stagModel } from './model';
import { createBurningStag, stagCamera, STAG_VIEW } from './scene';

it('wraps every branch in closed bark, standing on the sand', () => {
  const { positions, looks, indices } = stagModel();
  const count = positions.length / 3;
  expect(looks.length).toBe(4 * count);
  expect([...positions, ...looks].every(Number.isFinite)).toBe(true);
  let low = Infinity, high = -Infinity, open = 0;
  for (let i = 1; i < positions.length; i += 3) { low = Math.min(low, positions[i]!); high = Math.max(high, positions[i]!); }
  expect(low).toBeGreaterThan(-0.05);
  expect(high).toBeGreaterThan(2.6);
  const edges = new Set<string>();
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    expect(indices[i + k]).toBeLessThan(count);
    edges.add(`${indices[i + k]},${indices[i + ((k + 1) % 3)]}`);
  }
  // Every edge has its twin the other way, but for the tiny rings at both ends of a branch.
  for (const edge of edges) if (!edges.has(edge.split(',').reverse().join())) open++;
  expect(open / edges.size).toBeLessThan(0.05);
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
    const scene = await createBurningStag(gpu, output, { cell: 0.05 });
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
        const y = scene.points[4 * i + 1]!, burnt = 1 - state[4 * i + 1]!;
        if (y < 0.5) { low += burnt; lows++; } else if (y > 1.9) { top += burnt; tops++; }
      }
      return { legs: low / lows, antlers: top / tops, flames: warm(0, 60), sand: warm(70, 90) };
    };
    const first = await run(1);
    const later = await run(240);
    expect(later.legs).toBeGreaterThan(0.1);
    expect(later.legs).toBeGreaterThan(3 * later.antlers);
    // The sunset is orange too, so count what the fire adds.
    expect(later.flames - first.flames).toBeGreaterThan(200);
    expect(later.sand - first.sand).toBeGreaterThan(25);
    scene.relight();
    const fresh = await run(2);
    expect(fresh.legs).toBeLessThan(0.01);
    expect(scene.time).toBeCloseTo(2 / 30, 6);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);
