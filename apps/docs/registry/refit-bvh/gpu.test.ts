/**
 * Each of these single changes fails a test here or in refit-bvh.test.ts. Metal, 2026-12-23.
 *   refit-bvh.wgsl  drop the rounding margin and the hair; read an empty box as one that holds
 *                   everything; forget the second root; ignore tMin; keep only the nearest child;
 *                   do not prune behind a hit; visit the first child, not the nearest; turn boxes
 *                   the other way
 *   passes          fit an item's box into its neighbour's slot; keep absent items; read the wrong
 *                   node's children; fit z from y; refit only once
 *   arrange.ts      ignore the room under a split; split at the middle
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { compute, frame, init, storage } from 'vgpu/node';
import probe from './probe.wgsl';
import { createRefitBvh } from './refit-bvh';
import { axes, closest, type Shape, type TestRay } from './reference';

let gpu: Awaited<ReturnType<typeof init>> | undefined, reason = '';
beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    reason = `Native WebGPU unavailable: ${error}`;
  }
});
afterAll(() => gpu?.dispose());

let seed = 7;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const within = (reach: number) => Math.fround((2 * random() - 1) * reach);
const unit = (n: number) => { const v = Array.from({ length: n }, () => within(1) + 1e-3), l = Math.hypot(...v); return v.map((x) => Math.fround(x / l)); };

function shapes(count: number, reach: number): Shape[] {
  return Array.from({ length: count }, (_, i) => ({
    center: [within(reach), within(reach), within(reach)], turn: i % 5 === 0 ? [0, 0, 0, 1] : unit(4),
    half: [0.05 + 0.5 * random(), 0.05 + 0.2 * random(), i % 9 === 0 ? 0 : 0.3 * random()].map(Math.fround), radius: i % 4 === 1 ? Math.fround(0.05 + 0.3 * random()) : 0, absent: i % 11 === 3,
  }));
}
/** Rays at the shapes, and rays that run along the faces and edges of the upright ones. */
function rays(list: readonly Shape[], count: number, reach: number): TestRay[] {
  return Array.from({ length: count }, (_, i) => {
    const s = list[i % list.length]!, origin = [within(2 * reach), within(2 * reach), within(2 * reach)];
    if (i % 4 === 3) {
      const axis = i % 3, direction = [0, 0, 0], start = s.center.map((v, k) => Math.fround(v + (k === (axis + 1) % 3 ? 0.999 : 0.4) * (s.radius || s.half[k]!)));
      direction[axis] = i & 8 ? 1 : -1;
      start[axis] = Math.fround(s.center[axis]! - 3 * direction[axis]!);
      return { origin: start, direction, tMin: 0, tMax: 1e30 };
    }
    const direction = s.center.map((v, k) => Math.fround(v + 0.3 * within(1) - origin[k]!));
    return { origin, direction, tMin: i % 7 === 0 ? 0.5 : 0, tMax: i % 5 === 0 ? 0.9 : 40 };
  });
}
const packShapes = (list: readonly Shape[]) => Float32Array.from(list.flatMap((s) => [...s.center, s.radius, ...s.half, Number(s.absent ?? false), ...s.turn]));
const packRays = (list: readonly TestRay[]) => Float32Array.from(list.flatMap((r) => [...r.origin, r.tMin, ...r.direction, r.tMax]));
function boxes(list: readonly Shape[]) {
  return Float32Array.from(list.flatMap((s) => {
    const turned = axes(s.turn), e = [0, 1, 2].map((k) => s.radius || turned.reduce((sum, axis, j) => sum + Math.abs(axis[k]!) * s.half[j]!, 0));
    return [...s.center.map((v, k) => v - e[k]!), 0, ...s.center.map((v, k) => v + e[k]!), 0];
  }));
}

async function scene(first: readonly Shape[]) {
  const device = gpu!, input = storage(device, 48 * first.length, 'read'), bounds = storage(device, 32 * first.length);
  const tree = await createRefitBvh(device, { count: first.length, bounds });
  const bound = compute(device, probe, { entry: 'bound', set: { shapes: input, bounds } });
  tree.set({ boxes: boxes(first) });
  return {
    tree,
    async trace(list: readonly Shape[], batch: readonly TestRay[]) {
      const rayBuffer = storage(device, 32 * batch.length, 'read'), hits = storage(device, 16 * batch.length);
      input.write(packShapes(list));
      rayBuffer.write(packRays(batch));
      const trace = compute(device, probe, { entry: 'trace', set: { shapes: input, nodes: tree.nodes, order: tree.order, rays: rayBuffer, hits } });
      frame(device, (f) => {
        f.computePass((pass) => pass.dispatch(bound, Math.ceil(list.length / 64)));
        tree.encode(f);
        f.computePass((pass) => pass.dispatch(trace, Math.ceil(batch.length / 64)));
      });
      const data = await hits.read(), u = new Uint32Array(data), f = new Float32Array(data);
      trace.dispose();
      return batch.map((_, i) => ({ item: u[4 * i] === 0xffffffff ? -1 : u[4 * i]!, t: f[4 * i + 1]!, any: u[4 * i + 2] === 1, visits: u[4 * i + 3]! }));
    },
    dispose() { tree.dispose(); bound.dispose(); },
  };
}

/** Compare with trying every shape. A ray that a hair of growth would change has no right answer in 32 bits. */
function differences(found: Awaited<ReturnType<Awaited<ReturnType<typeof scene>>['trace']>>, list: readonly Shape[], batch: readonly TestRay[]) {
  const wrong: string[] = [];
  let unclear = 0, hits = 0;
  batch.forEach((ray, i) => {
    const want = closest(ray, list), wide = closest(ray, list, 2e-5), thin = closest(ray, list, -2e-5), got = found[i]!;
    if (want.item !== wide.item || (want.item !== thin.item && list[want.item]?.half[2] !== 0)) { unclear++; return; }
    if (want.item >= 0) hits++;
    if (got.any !== want.item >= 0) wrong.push(`ray ${i}: any ${got.any}`);
    if (got.item !== want.item) wrong.push(`ray ${i}: item ${got.item}, expected ${want.item}`);
    else if (want.item >= 0 && Math.abs(got.t - want.t) > 1e-4 * Math.max(1, want.t)) wrong.push(`ray ${i}: t ${got.t}, expected ${want.t}`);
  });
  return { wrong, unclear: unclear / batch.length, hits: hits / batch.length };
}

it('finds what trying every shape finds, before and after everything moves', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  // Trees of one level, of an even and an odd number of levels, and sizes that leave a node half full.
  for (const [count, reach] of [[1, 1], [3, 1], [9, 2], [40, 3], [700, 6]] as const) {
    const start = shapes(count, reach), world = await scene(start), batch = rays(start, 600, reach);
    try {
      const still = differences(await world.trace(start, batch), start, batch);
      expect(still.wrong).toEqual([]);
      expect(still.unclear).toBeLessThan(0.05);
      expect(still.hits).toBeGreaterThan(0.2);
      // Each shape goes somewhere else, others are absent now, and nobody arranged the tree again.
      const moved = shapes(count, reach), next = rays(moved, 600, reach);
      expect(differences(await world.trace(moved, next), moved, next).wrong).toEqual([]);
    } finally {
      world.dispose();
    }
  }
}, 60_000);

it('visits few nodes when it is arranged well', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  const list = shapes(2000, 12).map((s) => ({ ...s, absent: false })), world = await scene(list), batch = rays(list, 1000, 12);
  try {
    const mean = (hits: readonly { visits: number }[]) => hits.reduce((sum, hit) => sum + hit.visits, 0) / hits.length;
    const good = mean(await world.trace(list, batch));
    world.tree.set({ order: Uint32Array.from({ length: world.tree.slots }, (_, slot) => (slot < list.length ? slot : 0xffffffff)) });
    const listed = await world.trace(list, batch);
    expect(differences(listed, list, batch).wrong).toEqual([]);
    expect(mean(listed)).toBeGreaterThan(5 * good);
    // Nearest first, and nothing behind a hit.
    expect(good).toBeLessThan(16.5); // 15.7 on Metal
    // Nothing before tMin or past tMax either: these rays only ever read the first level.
    for (const range of [{ tMin: 100, tMax: 1e30 }, { tMin: 0, tMax: 1e-3 }]) {
      const away = batch.map((ray) => ({ ...ray, origin: [30, 30, 30], ...range }));
      expect(Math.max(...(await world.trace(list, away)).map((hit) => hit.visits))).toBeLessThanOrEqual(2);
    }
  } finally {
    world.dispose();
  }
}, 60_000);

it('says what is wrong with its input', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  const bounds = storage(gpu, 32 * 5);
  await expect(createRefitBvh(gpu, { count: 6, bounds })).rejects.toThrow('192 bytes');
  await expect(createRefitBvh(gpu, { count: 0, bounds })).rejects.toThrow('count');
  const tree = await createRefitBvh(gpu, { count: 5, bounds });
  expect(() => frame(gpu!, (f) => tree.encode(f))).toThrow('call set before encode');
  expect(() => tree.set({ boxes: new Float32Array(8) })).toThrow('40 numbers');
  expect(() => tree.set({ order: new Uint32Array(8) })).toThrow('16 slots');
  tree.dispose();
  tree.dispose();
  expect(() => tree.set({ boxes: new Float32Array(40) })).toThrow('disposed');
});
