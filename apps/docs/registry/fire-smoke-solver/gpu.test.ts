import { compute, frame, init, sampler, storage, texture } from 'vgpu/node';
import { expect, it, type TestContext } from 'vitest';
import type { Gpu } from 'vgpu';
import { createFireSmokeSolver, fireSmokeGasValue, type FireSmokeSolverOptions } from './fire-smoke-solver';
import { FireSmokeReference } from './reference';
import ball from './ball.wgsl';
import smoothProbe from './smooth-probe.wgsl';

async function withGpu(ctx: TestContext, run: (gpu: Gpu) => Promise<void>) {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try { await run(gpu); } finally { gpu.dispose(); }
}
const all = { mipLevel: 0, region: 'all' } as const;
const rms = (values: Iterable<number>) => { let s = 0, n = 0; for (const v of values) { s += v * v; n++; } return Math.sqrt(s / n); };
type V3 = [number, number, number];

it('agrees with a double-precision step that solves the pressure exactly', (ctx) => withGpu(ctx, async (gpu) => {
  const size: V3 = [16, 24, 16], cell = 0.05, origin: V3 = [-0.4, 0, -0.4];
  const middle: V3 = [0.03, 0.62, 0.05];
  const solid = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  compute(gpu, ball, { set: { solid, ball: { center: middle.map((v, a) => (v - origin[a]!) / cell), radius: 2.4 } } }).dispatch(4, 6, 4);
  const inside = (q: V3) => Math.hypot(...q.map((v, a) => v + 0.5 - (middle[a]! - origin[a]!) / cell)) < 2.4;
  const gas = { gravity: 6, swirl: 5, wind: [0.4, 0, -0.2] as V3, smokeWeight: 0.1 };
  const emitter = { center: [0, 0.18, 0] as V3, radius: [0.2, 0.15, 0.2] as V3, softness: 0.5, velocity: [0.3, 1.4, 0] as V3, push: 9, fuel: 9, smoke: 2, temperature: 800, unrest: 0 };
  const solver = await createFireSmokeSolver(gpu, { size, cell, origin, solid, emitters: [emitter], gas, cycles: 8 });
  const reference = new FireSmokeReference(size, cell, origin, inside, new Set(['-y']));
  for (let i = 0; i < reference.velocity.length; i += 3) reference.velocity.set(gas.wind, i);
  const value = fireSmokeGasValue(gas);
  for (let k = 0; k < 6; k++) {
    frame(gpu, (f) => solver.encode(f, 0.03));
    reference.step(0.03, value, [emitter]);
  }
  const cells = await solver.gas.readFloats(all), speeds = await solver.velocity.readFloats(all);
  // Each channel against its own size, so a small one cannot hide behind the temperature.
  for (const c of [0, 1, 2, 3]) {
    const mine = Array.from({ length: cells.length / 4 }, (_, i) => cells[4 * i + c]!), theirs = mine.map((_, i) => reference.gas[4 * i + c]!);
    expect(rms(theirs), `channel ${c} is not empty`).toBeGreaterThan(0);
    expect(rms(mine.map((v, i) => v - theirs[i]!)) / rms(theirs), `gas channel ${c}`).toBeLessThan(0.02);
  }
  const difference: number[] = [], scale: number[] = [];
  for (let i = 0; i < speeds.length / 4; i++) for (const a of [0, 1, 2]) {
    difference.push(speeds[4 * i + a]! - reference.velocity[3 * i + a]!);
    scale.push(reference.velocity[3 * i + a]!);
  }
  expect(rms(difference) / rms(scale)).toBeLessThan(0.01);
  solver.dispose();
}), 120_000);

it('lets out exactly as much as flows in, around a solid too', (ctx) => withGpu(ctx, async (gpu) => {
  const size: V3 = [32, 48, 32], cell = 0.03;
  const solid = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  compute(gpu, ball, { set: { solid, ball: { center: [16, 22, 15], radius: 6 } } }).dispatch(8, 12, 8);
  const solver = await createFireSmokeSolver(gpu, { size, cell, solid, gas: { expansion: 0 },
    emitters: [{ center: [0, 0.12, 0], radius: [0.2, 0.1, 0.2], fuel: 8 }] });
  for (let k = 0; k < 60; k++) frame(gpu, (f) => solver.encode(f, 1 / 60));
  const v = await solver.velocity.readFloats(all), g = await solver.gas.readFloats(all);
  const [nx, ny, nz] = size, at = (x: number, y: number, z: number, a: number) => v[4 * (x + (nx + 1) * (y + (ny + 1) * z)) + a]!;
  const net: number[] = [], flow: number[] = [];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (Math.hypot(x + 0.5 - 16, y + 0.5 - 22, z + 0.5 - 15) < 6) {
      for (const a of [0, 1, 2]) expect(at(x, y, z, a)).toBe(0);
      expect(g[4 * (x + nx * (y + ny * z)) + 1]).toBe(0);
      continue;
    }
    net.push(at(x + 1, y, z, 0) - at(x, y, z, 0) + at(x, y + 1, z, 1) - at(x, y, z, 1) + at(x, y, z + 1, 2) - at(x, y, z, 2));
    flow.push(at(x, y, z, 1));
    if (y === 0) expect(at(x, 0, z, 1)).toBe(0);
  }
  expect(Math.max(...flow)).toBeGreaterThan(0.8);
  expect(rms(net) / rms(flow)).toBeLessThan(0.01);
  solver.dispose();
}), 120_000);

it('carries smoke with the wind, lifts what is hot and drops what is heavy', (ctx) => withGpu(ctx, async (gpu) => {
  const run = async (options: Partial<FireSmokeSolverOptions>, temperature: number) => {
    const size: V3 = [48, 48, 24];
    const base = { size, cell: 0.05, origin: [-1.2, -1.2, -0.6] as V3, closed: [] as const };
    const solver = await createFireSmokeSolver(gpu, { ...base, ...options, emitters: [{ center: [-0.4, 0, 0], radius: [0.25, 0.25, 0.25], smoke: 20, temperature, unrest: 0 }] });
    frame(gpu, (f) => solver.encode(f, 0.02));
    solver.set({ emitters: [] });
    const measure = async () => {
      const g = await solver.gas.readFloats(all);
      let mass = 0, x = 0, y = 0;
      for (let i = 0; i < g.length / 4; i++) { const s = g[4 * i + 1]!; mass += s; x += s * (i % 48); y += s * (Math.floor(i / 48) % 48); }
      return { mass, x: (x / mass) * 0.05, y: (y / mass) * 0.05 };
    };
    const before = await measure();
    for (let k = 0; k < 30; k++) frame(gpu, (f) => solver.encode(f, 0.02));
    const after = await measure();
    solver.dispose();
    return { dx: after.x - before.x, dy: after.y - before.y, mass: after.mass / before.mass };
  };
  const drift = await run({ gas: { wind: [1.2, 0, 0], gravity: 0, swirl: 0, smokeLife: 1e6 } }, 0);
  // 1.2 m/s for 0.6 s. Keeping smoke above zero trims its front and feeds its tail, so a small puff lags.
  expect(Math.abs(drift.dx - 0.72)).toBeLessThan(0.05 * 0.72);
  expect(Math.abs(drift.dy)).toBeLessThan(0.005);
  expect(Math.abs(drift.mass - 1)).toBeLessThan(0.03);
  expect((await run({}, 900)).dy).toBeGreaterThan(0.1);
  expect((await run({ gas: { smokeWeight: 1 } }, 0)).dy).toBeLessThan(-0.05);
}), 120_000);

it('reads the gas as a cubic B-spline', (ctx) => withGpu(ctx, async (gpu) => {
  const size: V3 = [16, 16, 16];
  const gas = texture(gpu, { kind: '3d', size, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  compute(gpu, ball, { set: { solid: gas, ball: { center: [8.5, 8.5, 8.5], radius: 0.6 } } }).dispatch(4, 4, 4);
  const results = storage(gpu, 64 * 16, 'read-write');
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  compute(gpu, smoothProbe, { set: { gas, samp, results, grid: { origin: [-1, 2, 0.5], cell: 0.1, size, dt: 0 } } }).dispatch(1);
  const read = new Float32Array(await results.read());
  const spline = (x: number) => { const d = Math.abs(x); return d < 1 ? 2 / 3 - d * d + (d * d * d) / 2 : d < 2 ? (2 - d) ** 3 / 6 : 0; };
  for (let i = 0; i < 64; i++) {
    const x = (i / 32) * 6 - 3;
    // Hardware blends in steps of 1/256, so eight reads agree to about a hundredth of the peak.
    expect(Math.abs(read[4 * i]! - spline(x) * spline(0.3) * spline(-0.6)), `x ${x}`).toBeLessThan(0.004);
    expect(Math.abs(read[4 * i + 3]! - 1)).toBeLessThan(0.004); // alpha is 1 everywhere
  }
}));

it('shares a wick among the cells around it, and adds up many', (ctx) => withGpu(ctx, async (gpu) => {
  const size: V3 = [16, 24, 16], cell = 0.1, origin: V3 = [1, -2, 0.5];
  // Metres, then strength: one between cells, two on the same spot, one half outside, one far away, one off.
  const wicks = [[1.43, -1.12, 1.27, 0.8], [2.05, -0.55, 1.75, 0.9], [2.05, -0.55, 1.75, 0.9], [1.02, -1.5, 1, 1], [9, 9, 9, 1], [2.4, -1.4, 1.1, 0]];
  const points = storage(gpu, 16 * wicks.length, 'read-write');
  points.write(Float32Array.from(wicks.flat()));
  const solver = await createFireSmokeSolver(gpu, { size, cell, origin, gas: { gravity: 0, smokeLife: 1e6 },
    wicks: { points, fuel: 2, smoke: 5, temperature: 0, unrest: 0 } }); // cold: nothing lights, so fuel only gathers
  const expected = new Float64Array(size[0] * size[1] * size[2]);
  for (const [x, y, z, strength] of wicks as [number, number, number, number][]) {
    for (let k = 0; k < expected.length; k++) {
      const q = [k % size[0], Math.floor(k / size[0]) % size[1], Math.floor(k / size[0] / size[1])];
      expected[k]! += strength * [x, y, z].reduce((w, v, a) => w * Math.max(0, 1 - Math.abs((v - origin[a]!) / cell - 0.5 - q[a]!)), 1);
    }
  }
  frame(gpu, (f) => solver.encode(f, 0.1));
  const g = await solver.gas.readFloats(all);
  let worst = 0, total = 0;
  expected.forEach((m, k) => {
    const share = Math.min(m, 1);
    total += share;
    worst = Math.max(worst, Math.abs(g[4 * k + 2]! - 0.2 * share), Math.abs(g[4 * k + 1]! - 0.5 * share));
  });
  expect(total).toBeGreaterThan(2.5);
  expect(worst).toBeLessThan(0.0005);
  solver.set({ wicks: { fuel: 0, smoke: 0 } });
  frame(gpu, (f) => solver.encode(f, 0.1));
  const later = await solver.gas.readFloats(all);
  expect(later.reduce((s, v, i) => (i % 4 === 2 ? s + v : s), 0)).toBeCloseTo(g.reduce((s, v, i) => (i % 4 === 2 ? s + v : s), 0), 2);
  await expect(createFireSmokeSolver(gpu, { size, cell, wicks: { points, count: 7 } })).rejects.toThrow('wicks.count');
  expect(() => solver.set({ wicks: { unrest: 2 } })).toThrow('wicks.unrest');
  solver.dispose();
}), 120_000);

it('is left alone by wicks that are out', (ctx) => withGpu(ctx, async (gpu) => {
  const points = storage(gpu, 64, 'read-write');
  points.write(Float32Array.from({ length: 16 }, (_, i) => (i % 4 === 3 ? 0 : 0.4)));
  const run = async (wicks?: { points: typeof points; smoke: number }) => {
    const solver = await createFireSmokeSolver(gpu, { size: [16, 24, 16], cell: 0.05, wicks, emitters: [{ center: [0, 0.2, 0], radius: [0.2, 0.1, 0.2], fuel: 8 }] });
    for (let k = 0; k < 20; k++) frame(gpu, (f) => solver.encode(f, 0.02));
    const gas = await solver.gas.readFloats(all);
    solver.dispose();
    return gas;
  };
  const alone = await run();
  expect(Math.max(...alone)).toBeGreaterThan(300);
  // Wicks that are out join no chain, so nothing of theirs may reach the gas.
  expect(await run({ points, smoke: 50 })).toEqual(alone);
}), 120_000);

it('starts over on reset and says what is wrong with its input', (ctx) => withGpu(ctx, async (gpu) => {
  const good = { size: [16, 16, 16] as const, cell: 0.1 };
  await expect(createFireSmokeSolver(gpu, { ...good, size: [16, 20, 16] })).rejects.toThrow('size[1]');
  await expect(createFireSmokeSolver(gpu, { ...good, closed: ['down' as '-y'] })).rejects.toThrow('closed');
  await expect(createFireSmokeSolver(gpu, { ...good, gas: { flameLife: 0 } })).rejects.toThrow('gas.flameLife');
  const solver = await createFireSmokeSolver(gpu, { ...good, emitters: [{ center: [0, 0.4, 0], radius: [0.3, 0.3, 0.3], fuel: 5 }] });
  expect(() => frame(gpu, (f) => solver.encode(f, 0))).toThrow('dt');
  expect(() => solver.set({ emitters: Array.from({ length: 17 }, () => ({ center: [0, 0, 0] as const, radius: [1, 1, 1] as const })) })).toThrow('16');
  const run = async () => { for (let k = 0; k < 5; k++) frame(gpu, (f) => solver.encode(f, 0.02)); return solver.gas.readFloats(all); };
  const first = await run();
  expect(Math.max(...first)).toBeGreaterThan(100);
  solver.reset();
  expect(await run()).toEqual(first);
  solver.dispose();
  expect(() => solver.reset()).toThrow('dispose');
}), 120_000);
