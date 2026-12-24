import { compute, frame, init, sampler, storage, texture } from 'vgpu/node';
import { expect, it, type TestContext } from 'vitest';
import type { Gpu } from 'vgpu';
import { createFireSmokeSolver } from '../fire-smoke-solver/fire-smoke-solver';
import { knot } from './demo/knot';
import { createFireSpread, fireSpreadNearest, fireSpreadPoints, fireSpreadRules } from './fire-spread';
import { spreadReference, type SpreadPoint } from './reference';
import warmShader from './warm.wgsl';

async function withGpu(ctx: TestContext, run: (gpu: Gpu) => Promise<void>) {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try { await run(gpu); } finally { gpu.dispose(); }
}
const all = { mipLevel: 0, region: 'all' } as const;

it('finds what is near on a flat sheet as fast as on a solid', () => {
  // A square of 24,000 points with no thickness at all.
  const positions = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], indices = [0, 1, 2, 0, 2, 3];
  const points = fireSpreadPoints(positions, indices, 1 / 155), places = points.filter((_, i) => i % 4 < 3);
  expect(points.length / 4).toBeGreaterThan(24_000);
  const start = performance.now(), nearest = fireSpreadNearest(places, points);
  // Comparing every pair takes many seconds.
  expect(performance.now() - start).toBeLessThan(1500);
  nearest.forEach((n, i) => { if (n !== i) throw new Error(`point ${i} found ${n}`); });
});

it('covers a mesh evenly, by area', () => {
  // A 2 x 1 rectangle cut into one large and many thin triangles, and a small square far away.
  const positions = [0, 0, 0, 2, 0, 0, 2, 1, 0], indices = [0, 1, 2];
  for (let i = 0; i <= 40; i++) positions.push(0.05 * i, 0.025 * i, 0, 0.05 * i, 1, 0);
  for (let i = 0; i < 40; i++) indices.push(3 + 2 * i, 5 + 2 * i, 4 + 2 * i, 5 + 2 * i, 6 + 2 * i, 4 + 2 * i);
  const base = positions.length / 3;
  positions.push(5, 0, 0, 5.5, 0, 0, 5.5, 0.5, 0, 5, 0.5, 0);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  const points = fireSpreadPoints(positions, indices, 0.05);
  expect(Math.abs(points.length / 4 - (2 + 0.25) / 0.05 ** 2)).toBeLessThan(2);
  const inside = (x0: number, x1: number, y0: number, y1: number) => { let n = 0; for (let i = 0; i < points.length; i += 4) if (points[i]! >= x0 && points[i]! < x1 && points[i + 1]! >= y0 && points[i + 1]! < y1) n++; return n; };
  for (let x = 0; x < 2; x += 0.5) for (let y = 0; y < 1; y += 0.5) expect(Math.abs(inside(x, x + 0.5, y, y + 0.5) - 100)).toBeLessThan(16);
  expect(Math.abs(inside(5, 6, 0, 1) - 100)).toBeLessThan(3);
  expect(fireSpreadPoints(positions, indices, 0.05)).toEqual(points);
  expect(() => fireSpreadPoints(positions, [0, 1], 0.05)).toThrow('indices');
  expect(() => fireSpreadPoints(positions, [0, 1, 999], 0.05)).toThrow('indices[2]');
  expect(() => fireSpreadPoints(positions, indices, 50)).toThrow('spacing');
});

it('finds the nearest point of every vertex', () => {
  const mesh = knot(60, 8), points = fireSpreadPoints(mesh.positions, mesh.indices, 0.03);
  const probe = Float32Array.from([...mesh.positions, 0.6, 0.9, 0.3, -0.5, 0.1, 0]); // two well off the surface
  const found = fireSpreadNearest(probe, points);
  const gap = (v: number, i: number) => Math.hypot(...[0, 1, 2].map((a) => probe[3 * v + a]! - points[4 * i + a]!));
  for (let v = 0; v < found.length; v++) {
    let best = Infinity;
    for (let i = 0; i < points.length / 4; i++) best = Math.min(best, gap(v, i));
    expect(gap(v, found[v]!)).toBeCloseTo(best, 9);
  }
});

it('warms, catches, creeps and burns out like the reference', (ctx) => withGpu(ctx, async (gpu) => {
  // Two crossed planks of points in still gas that is warm, but not enough to light them, above one height.
  const places: number[][] = [];
  for (let i = 0; i < 24; i++) for (let j = 0; j < 4; j++) places.push([0.02 * i, 0.31 + 0.018 * j, 0.2], [0.23 + 0.017 * j, 0.1 + 0.019 * i, 0.215]);
  const rules = { ignition: 330, catchTime: 0.3, coolTime: 1.4, burnTime: 1.5, variety: 0.8, reach: 0.03 };
  const size = [16, 16, 16] as const, cell = 0.05, grid = { origin: [-0.1, 0, 0] as [number, number, number], cell, size: [...size] as [number, number, number], dt: 0 };
  const gas = texture(gpu, { kind: '3d', size, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  compute(gpu, warmShader, { set: { gas, warm: { below: 0, above: 180, level: 7, pad: 0 } } }).dispatch(4, 4, 4);
  const fire = { gas, sampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }), grid };
  const spread = await createFireSpread(gpu, { points: Float32Array.from(places.flatMap((p) => [...p, 0.5])), ...rules });
  const read = async (): Promise<SpreadPoint[]> => {
    const s = await spread.state.readFloats(all);
    return places.map((_, i) => ({ heat: s[4 * i]!, fuel: s[4 * i + 1]!, burning: s[4 * i + 2]!, own: s[4 * i + 3]! }));
  };
  const dt = 1 / 60;
  spread.ignite([0, 0.33, 0.2], 0.05);
  frame(gpu, (f) => spread.encode(f, fire, dt));
  const start = await read();
  expect(start.filter((s) => s.burning > 0).length).toBeGreaterThan(3);
  expect(start.filter((s) => s.burning > 0).length).toBeLessThan(20);
  expect(new Set(start.map((s) => s.own.toFixed(3))).size).toBeGreaterThan(150);
  // The gas as the shader reads it: a ramp one cell wide, and four fifths of what lies one and a half cells off.
  const at = (y: number) => 180 * Math.min(1, Math.max(0, y / cell - 6.5));
  const around = (p: readonly number[]) => Math.max(at(p[1]!), 0.8 * at(p[1]! + 1.5 * cell));
  let done = 0;
  for (const steps of [40, 80, 160]) {
    for (; done < steps; done++) frame(gpu, (f) => spread.encode(f, fire, dt));
    const expected = spreadReference(places, start, around, rules, dt, steps), mine = await read();
    for (const [key, slack] of [['heat', 3], ['fuel', 0.003], ['burning', 0.008]] as const) {
      const worst = Math.max(...mine.map((s, i) => Math.abs(s[key] - expected[i]![key])));
      expect(worst, `${key} after ${steps} steps`).toBeLessThan(slack);
    }
  }
  const last = await read();
  expect(last.some((s) => s.fuel < 0.3)).toBe(true);
  // What it hands the solver: where the points are, and how strongly each burns times its own strength.
  const wicks = new Float32Array(await spread.wicks.read());
  last.forEach((s, i) => {
    expect(Math.abs(wicks[4 * i + 3]! - 0.5 * s.burning)).toBeLessThan(0.001);
    expect(wicks[4 * i + 1]).toBeCloseTo(places[i]![1]!, 5);
  });
  spread.reset();
  frame(gpu, (f) => spread.encode(f, fire, dt));
  expect((await read()).every((s) => s.fuel === 1 && s.burning === 0)).toBe(true);
  spread.dispose();
}), 120_000);

it('climbs faster than it creeps in a real fire, and leaves the wood burnt', (ctx) => withGpu(ctx, async (gpu) => {
  // An upright board, lit in the middle.
  const positions = [-0.15, 0.1, 0, 0.15, 0.1, 0, 0.15, 0.5, 0, -0.15, 0.5, 0], cell = 0.025;
  const points = fireSpreadPoints(positions, [0, 1, 2, 0, 2, 3], 0.02);
  const spread = await createFireSpread(gpu, { points, burnTime: 3 });
  const fire = await createFireSmokeSolver(gpu, { size: [16, 32, 16], cell, wicks: { points: spread.wicks, fuel: 7 } });
  spread.ignite([0, 0.25, 0], 0.05);
  const reach = async () => {
    const s = await spread.state.readFloats(all);
    let up = 0, side = 0, burnt = 0;
    for (let i = 0; i < points.length / 4; i++) if (s[4 * i + 1]! < 0.98) { burnt++; up = Math.max(up, points[4 * i + 1]! - 0.25); side = Math.max(side, Math.abs(points[4 * i]!)); }
    return { up, side, burnt: burnt / (points.length / 4) };
  };
  const run = async (seconds: number) => { for (let k = 0; k < 60 * seconds; k++) { frame(gpu, (f) => { spread.encode(f, fire, 1 / 60); fire.encode(f, 1 / 60); }); if (k % 30 === 0) await gpu.settled(); } return reach(); };
  const early = await run(1.2);
  expect(early.up).toBeGreaterThan(1.3 * early.side);
  expect(early.side).toBeGreaterThan(0.06);
  expect((await run(6)).burnt).toBeGreaterThan(0.9);
  for (const item of [spread, fire]) item.dispose();
}), 120_000);

it('follows points that move, and says what is wrong with its input', (ctx) => withGpu(ctx, async (gpu) => {
  const points = Float32Array.from([0, 0, 0, 1, 1, 0, 0, 1]);
  const places = storage(gpu, 32, 'read-write');
  const spread = await createFireSpread(gpu, { points, places });
  const gas = texture(gpu, { kind: '3d', size: [16, 16, 16], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const fire = { gas, sampler: sampler(gpu), grid: { origin: [0, 0, 0] as [number, number, number], cell: 1, size: [16, 16, 16] as [number, number, number], dt: 0 } };
  places.write(Float32Array.from([3, 4, 5, 1, 6, 7, 8, 1]));
  frame(gpu, (f) => spread.encode(f, fire, 0.01));
  expect([...new Float32Array(await spread.wicks.read())]).toEqual([3, 4, 5, 0, 6, 7, 8, 0]);
  expect(() => frame(gpu, (f) => spread.encode(f, fire, 0))).toThrow('dt');
  expect(() => spread.ignite([0, Number.NaN, 0], 1)).toThrow('center');
  expect(() => spread.set({ burnTime: 0 })).toThrow('burnTime');
  expect(() => fireSpreadRules({ variety: 2 })).toThrow('variety');
  await expect(createFireSpread(gpu, { points: new Float32Array(3) })).rejects.toThrow('points');
  await expect(createFireSpread(gpu, { points: new Float32Array(12), places })).rejects.toThrow('places');
  spread.dispose();
  expect(() => spread.reset()).toThrow('dispose');
}), 120_000);
