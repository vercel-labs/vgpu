import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { compute, frame, init, storage, type StorageBuffer } from 'vgpu/node';
import type { Ray, Vec3 } from '../ray-primitive-intersections/ray-primitive-intersections';
import { createInstancedBvh, type InstancedBvhInstance, type InstancedBvhMesh } from './instanced-bvh';
import { instancedBvhReference, instancedBvhReferenceAmbiguous, type InstancedBvhReferenceHit } from './reference';
import probe from './probe.wgsl';

type Query = Awaited<ReturnType<typeof createInstancedBvh>>;
type Mesh = InstancedBvhMesh;
type Instance = InstancedBvhInstance;

const NONE = 0xffffffff;
const f32 = Math.fround;

let gpu: Awaited<ReturnType<typeof init>> | undefined;
let reason = '';
beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    reason = `Native WebGPU unavailable: ${error}`;
  }
});
afterAll(() => gpu?.dispose());

// --- scene helpers (test-side forward transforms only; the reference does its own) ---------------

const tri = (meshId: number, z = 0): Mesh => ({
  meshId,
  positions: Float32Array.of(0, 0, z, 1, 0, z, 0, 1, z),
  indices: Uint32Array.of(0, 1, 2),
});
const translate = (x: number, y: number, z: number, s: Vec3 = [1, 1, 1]) => [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, x, y, z, 1];
const ray = (origin: Vec3, direction: Vec3, tMin = 0, tMax = 1e30): Ray => ({
  origin: origin.map(f32) as Vec3,
  direction: direction.map(f32) as Vec3,
  tMin: f32(tMin),
  tMax: f32(tMax),
});

type Hit = InstancedBvhReferenceHit;

function upload(data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, access: 'read' | 'read-write' = 'read') {
  const buffer = storage(gpu!, data.byteLength, access);
  buffer.write(data);
  return buffer;
}
const packRays = (rays: readonly Ray[]) =>
  new Float32Array(rays.flatMap((r) => [...r.origin, r.tMin, ...r.direction, r.tMax]));

function decode(bytes: ArrayBuffer, count: number): Hit[] {
  const f = new Float32Array(bytes);
  const u = new Uint32Array(bytes);
  return Array.from({ length: count }, (_, i) => ({
    t: f[6 * i]!,
    u: f[6 * i + 1]!,
    v: f[6 * i + 2]!,
    instanceId: u[6 * i + 3]!,
    meshId: u[6 * i + 4]!,
    triangleId: u[6 * i + 5]!,
  }));
}

/** Packed closest and any batches in one frame (both read one transform state). */
async function packed(query: Query, rays: readonly Ray[]) {
  const input = upload(packRays(rays));
  const hits = storage(gpu!, 24 * rays.length, 'read-write');
  const blocked = storage(gpu!, 4 * rays.length, 'read-write');
  frame(gpu!, (f) => {
    query.encode(f, { rays: input, hits, count: rays.length });
    query.encode(f, { mode: 'any', rays: input, blocked, count: rays.length });
  });
  return { hits: decode(await hits.read(), rays.length), blocked: [...new Uint32Array(await blocked.read())] };
}

/** The caller-owned loop in a test entry, bound to the query's borrowed tables. */
async function fused(query: Query, rays: readonly Ray[]) {
  const input = upload(packRays(rays));
  const hits = storage(gpu!, 24 * rays.length, 'read-write');
  const blocked = storage(gpu!, 4 * rays.length, 'read-write');
  const kernel = compute(gpu!, probe, { set: { ...query.tables, rays: input, hits, blocked } });
  try {
    kernel.dispatch(Math.ceil(rays.length / 64));
    return { hits: decode(await hits.read(), rays.length), blocked: [...new Uint32Array(await blocked.read())] };
  } finally {
    kernel.dispose();
  }
}

/** Every disagreement with the world-space reference; ambiguous rays only need a hit in range. */
function disagreements(
  result: { hits: Hit[]; blocked: number[] },
  rays: readonly Ray[],
  meshes: readonly Mesh[],
  instances: readonly Instance[],
) {
  const failures: string[] = [];
  let ambiguous = 0;
  let hitCount = 0;
  rays.forEach((r, i) => {
    const actual = result.hits[i]!;
    const expected = instancedBvhReference(r, meshes, instances);
    if (instancedBvhReferenceAmbiguous(r, meshes, instances)) {
      ambiguous++;
      if (actual.instanceId !== NONE && !(actual.t >= r.tMin && actual.t <= r.tMax)) failures.push(`ray ${i}: t ${actual.t} out of range`);
      return;
    }
    const ids = (h: Hit) => [h.instanceId, h.meshId, h.triangleId].map((x) => x.toString(16)).join('/');
    if (ids(actual) !== ids(expected)) failures.push(`ray ${i}: closest ${ids(actual)}, expected ${ids(expected)}`);
    if (result.blocked[i] !== Number(expected.instanceId !== NONE)) failures.push(`ray ${i}: blocked ${result.blocked[i]}`);
    if (expected.instanceId === NONE) {
      if (actual.t !== r.tMax || actual.u !== 0 || actual.v !== 0) failures.push(`ray ${i}: miss ${actual.t},${actual.u},${actual.v}`);
      return;
    }
    hitCount++;
    const close = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));
    if (!close(actual.t, expected.t, 1e-4)) failures.push(`ray ${i}: t ${actual.t}, expected ${expected.t}`);
    if (!close(actual.u, expected.u, 1e-3) || !close(actual.v, expected.v, 1e-3)) failures.push(`ray ${i}: uv ${actual.u},${actual.v}, expected ${expected.u},${expected.v}`);
  });
  return { failures, ambiguous, hitCount };
}

// --- deterministic random scene --------------------------------------------------------------------

function randomScene(seed: number) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const soup: number[] = [];
  for (let i = 0; i < 40; i++) {
    const c = [between(-1, 1), between(-1, 1), between(-1, 1)];
    for (let k = 0; k < 3; k++) soup.push(...c.map((x) => x + between(-0.35, 0.35)));
  }
  const grid: number[] = [];
  const gridIndices: number[] = [];
  for (let y = 0; y <= 3; y++) for (let x = 0; x <= 3; x++) grid.push(x / 1.5 - 1, y / 1.5 - 1, 0);
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 3; x++) {
      const p = 4 * y + x;
      gridIndices.push(p, p + 1, p + 4, p + 1, p + 5, p + 4);
    }
  const meshes: Mesh[] = [
    { meshId: 0xfffffffe, positions: new Float32Array(soup), indices: Uint32Array.from({ length: 120 }, (_, i) => i) },
    { meshId: 3, positions: new Float32Array(grid), indices: new Uint32Array(gridIndices) },
    { ...tri(0), meshId: 2 ** 24 + 1 },
    { meshId: 8, positions: new Float32Array(), indices: new Uint32Array() },
  ];
  // Rotation times a sheared, nonuniform, optionally reflected scale, plus a translation.
  const affine = (reflect = false) => {
    const axis = [between(-1, 1), between(-1, 1), between(-1, 1)];
    const n = Math.hypot(...axis) || 1;
    const [x, y, z] = axis.map((a) => a / n) as Vec3;
    const a = between(0, 2 * Math.PI);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = [
      [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
      [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
      [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
    ];
    const k = [
      [between(0.5, 1.6) * (reflect ? -1 : 1), between(-0.4, 0.4), between(-0.4, 0.4)],
      [0, between(0.5, 1.6), between(-0.4, 0.4)],
      [0, 0, between(0.5, 1.6)],
    ];
    const m = Array(16).fill(0);
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) for (let j = 0; j < 3; j++) m[4 * col + row] += r[row]![j]! * k[j]![col]!;
    [12, 13, 14].forEach((i) => (m[i] = between(-2.5, 2.5)));
    m[15] = 1;
    return m;
  };
  const instances: Instance[] = [
    { instanceId: 0x1000003, meshId: 0xfffffffe, world: affine() },
    { instanceId: 5, meshId: 0xfffffffe, world: affine(true) },
    { instanceId: 0xfffffffe, meshId: 3, world: affine() },
    { instanceId: 0x1000001, meshId: 2 ** 24 + 1, world: affine(true) },
    { instanceId: 12, meshId: 8, world: translate(0, 0, 0, [10, 10, 10]) },
    { instanceId: 99, meshId: 3 },
    { instanceId: 7, meshId: 0xfffffffe, world: affine() },
  ];
  const worldVertex = (instance: Instance, mesh: Mesh, k: number): Vec3 => {
    const m = instance.world ?? translate(0, 0, 0);
    const p = [0, 1, 2].map((a) => mesh.positions[3 * mesh.indices[k]! + a]!);
    return [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as Vec3;
  };
  const makeRays = (current: readonly Instance[]) => {
    const rays: Ray[] = [];
    const solid = current.filter((i) => i.meshId !== 8);
    for (let i = 0; i < 320; i++) {
      // Aim at an interior point of a random world triangle, from a random side, with an
      // unnormalized direction; some rays stop short of it.
      const instance = solid[Math.floor(random() * solid.length)]!;
      const mesh = meshes.find((m) => m.meshId === instance.meshId)!;
      const k = 3 * Math.floor((random() * mesh.indices.length) / 3);
      const [a, b, c] = [0, 1, 2].map((j) => worldVertex(instance, mesh, k + j));
      const u = between(0.1, 0.45);
      const v = between(0.1, 0.45);
      const target = [0, 1, 2].map((j) => (1 - u - v) * a![j]! + u * b![j]! + v * c![j]!);
      const origin = [0, 1, 2].map((j) => target[j]! + between(-6, 6)) as Vec3;
      const scale = between(0.25, 4);
      const direction = [0, 1, 2].map((j) => (target[j]! - origin[j]!) * scale) as Vec3;
      const tMax = i % 5 === 0 ? between(0.2, 1.2) / scale : 1e30;
      rays.push(ray(origin, direction, i % 7 === 0 ? 0.1 / scale : 0, tMax));
    }
    for (let i = 0; i < 192; i++) {
      rays.push(ray([between(-6, 6), between(-6, 6), between(-6, 6)], [between(-1, 1), between(-1, 1), between(-1, 1)]));
    }
    return rays;
  };
  return { meshes, instances, makeRays, affine };
}

// --- tests -----------------------------------------------------------------------------------------

it('runs the first-pick snippet: one triangle, instance 41, t = 2', async (context) => {
  if (!gpu) return context.skip(reason);
  const query = await createInstancedBvh(gpu, { meshes: [tri(7)], instances: [{ instanceId: 41, meshId: 7 }] });
  try {
    const { hits, blocked } = await packed(query, [ray([0.25, 0.25, 2], [0, 0, -1], 0, 2)]);
    expect(hits[0]).toEqual({ t: 2, u: 0.25, v: 0.25, instanceId: 41, meshId: 7, triangleId: 0 });
    expect(blocked).toEqual([1]);
  } finally {
    query.dispose();
  }
});

it('keeps t a world-ray parameter: the worked value, nonunit local directions and inclusive endpoints', async (context) => {
  if (!gpu) return context.skip(reason);
  // Local triangle at z = 1. World z scale 2: from z = 6 along −2z the local ray starts at 3 along −z
  // and both hit at t = 2. With z scale 4 the local direction is −z/2, so normalizing it moves t.
  const meshes = [tri(11, 1)];
  const instances: Instance[] = [
    { instanceId: 1, meshId: 11, world: translate(10, 0, 0, [1, 1, 2]) },
    { instanceId: 2, meshId: 11, world: translate(20, 0, 0, [1, 1, 4]) },
    { instanceId: 3, meshId: 11, world: translate(30, 0, 0, [8, 0.5, 1]) },
  ];
  const rays = [
    ray([10.25, 0.25, 6], [0, 0, -2]),
    ray([10.25, 0.25, 6], [0, 0, -2], 2, 2),
    ray([10.25, 0.25, 6], [0, 0, -2], 0, 1.999),
    ray([10.25, 0.25, 6], [0, 0, -2], 2.001),
    ray([20.25, 0.25, 6], [0, 0, -2]),
    ray([20.25, 0.25, 6], [0, 0, -2], 1, 1),
    ray([32, 0.25, 5], [0, 0, -0.5]),
  ];
  const query = await createInstancedBvh(gpu, { meshes, instances });
  try {
    for (const result of [await packed(query, rays), await fused(query, rays)]) {
      const hit = (t: number, u: number, v: number, instanceId: number) => ({ t, u, v, instanceId, meshId: 11, triangleId: 0 });
      const miss = (t: number) => ({ t: f32(t), u: 0, v: 0, instanceId: NONE, meshId: NONE, triangleId: NONE });
      expect(result.hits).toEqual([
        hit(2, 0.25, 0.25, 1),
        hit(2, 0.25, 0.25, 1),
        miss(1.999),
        miss(1e30),
        hit(1, 0.25, 0.25, 2),
        hit(1, 0.25, 0.25, 2),
        hit(8, 0.25, 0.5, 3),
      ]);
      expect(result.blocked).toEqual([1, 1, 0, 0, 1, 1, 1]);
    }
  } finally {
    query.dispose();
  }
});

it('breaks exact ties by (instanceId, triangleId), keeps IDs above 2^24 and never hits empty geometry', async (context) => {
  if (!gpu) return context.skip(reason);
  const duplicate: Mesh = { meshId: 2 ** 24 + 5, positions: tri(0).positions, indices: Uint32Array.of(0, 1, 2, 0, 1, 2) };
  const empty: Mesh = { meshId: 9, positions: new Float32Array(), indices: new Uint32Array() };
  const meshes = [tri(7), duplicate, empty];
  // The higher ID comes first in input order, so a first-found rule fails.
  const instances: Instance[] = [
    { instanceId: 0x1000009, meshId: 7, world: translate(0, 0, 1) },
    { instanceId: 0x1000002, meshId: 7, world: translate(0, 0, 1) },
    { instanceId: 0x1000005, meshId: 2 ** 24 + 5, world: translate(0, 0, -1) },
    { instanceId: 0xfffffffe, meshId: 9, world: translate(0, 0, 0, [50, 50, 50]) },
  ];
  const rays = [
    ray([0.25, 0.25, 3], [0, 0, -1]),
    ray([0.25, 0.25, 3], [0, 0, -1], 2, 2),
    ray([0.25, 0.25, 3], [0, 0, -1], 0, 1.75),
    ray([0.25, 0.25, 3], [0, 0, -1], 2.5),
    ray([0.25, 0.25, 3], [0, 0, -1], 4, 4),
    ray([0.25, 0.25, 3], [0, 0, 1]),
    ray([5, 5, 3], [0, 0, -1]),
  ];
  const query = await createInstancedBvh(gpu, { meshes, instances });
  try {
    const expected = rays.map((r) => instancedBvhReference(r, meshes, instances));
    expect(expected.map((h) => h.instanceId)).toEqual([0x1000002, 0x1000002, NONE, 0x1000005, 0x1000005, NONE, NONE]);
    const a = await packed(query, rays);
    const b = await fused(query, rays);
    expect(a.hits).toEqual(expected.map((h) => ({ ...h, t: f32(h.t) })));
    expect(a.blocked).toEqual([1, 1, 0, 1, 1, 0, 0]);
    expect(b).toEqual(a);
  } finally {
    query.dispose();
  }
});

it('preserves local offsets at large translations and does not clip long parallel rays', async (context) => {
  if (!gpu) return context.skip(reason);
  const query = await createInstancedBvh(gpu, {
    meshes: [tri(7)],
    instances: [{ instanceId: 1, meshId: 7 }, { instanceId: 2, meshId: 7, world: translate(1e7, 0, 0, [3, 1, 1]) }],
  });
  try {
    const rays = [
      ray([10000001, 0.5, 1], [0, 0, -1]),
      ray([0.25, 0.25, 1], [0, 0, -(2 ** -100)], 0, 2 ** 101),
      ray([-1, 0.25, 1], [0, 0, -(2 ** -100)], 0, 2 ** 101),
    ];
    const result = await packed(query, rays);
    expect(await fused(query, rays)).toEqual(result);
    expect(result.hits.map((h) => h.instanceId)).toEqual([2, 1, NONE]);
    expect(result.hits[0]!.u).toBeCloseTo(1 / 3, 6);
    expect(result.hits[1]!.t).toBe(2 ** 100);
    expect(result.blocked).toEqual([1, 1, 0]);
  } finally {
    query.dispose();
  }
});

it('maps far origins through the complete inverse: a rotated, sheared instance near 1e7 matches the reference', async (context) => {
  if (!gpu) return context.skip(reason);
  // Local x maps to world (0, 3, 0) and local y to (-1, 0, 0.5); every origin row mixes axes,
  // so rounding any product or the inverse translation to f32 moves the hit by whole units.
  const meshes = [tri(7)];
  const instances: Instance[] = [{ instanceId: 3, meshId: 7, world: [0, 3, 0, 0, -1, 0, 0.5, 0, 0, 0, 2, 0, 1e7, -3e6, 2e7, 1] }];
  const rays: Ray[] = [];
  for (let i = 0; i < 64; i++) {
    // Barycentrics stay at least 0.03 from every edge; about half land outside the triangle.
    const u = ((i % 8) + 0.3) / 8;
    const v = (Math.floor(i / 8) + 0.45) / 8;
    const target = [1e7 - v, -3e6 + 3 * u, 2e7 + 0.5 * v];
    const offset = [4.5 - (i % 3), 2 * (i % 5) - 4, 9];
    const origin = target.map((x, j) => f32(x + offset[j]!)) as Vec3;
    rays.push(ray(origin, target.map((x, j) => x - origin[j]!) as Vec3));
  }
  const query = await createInstancedBvh(gpu, { meshes, instances });
  try {
    const result = await packed(query, rays);
    expect(await fused(query, rays)).toEqual(result);
    const { failures, ambiguous, hitCount } = disagreements(result, rays, meshes, instances);
    expect(failures).toEqual([]);
    expect(ambiguous).toBe(0);
    expect(hitCount).toBeGreaterThan(20);
  } finally {
    query.dispose();
  }
});

it('keeps an inverse offset that cancels in f64: hits local (0.125, 0.125), not (1.125, 0.125)', async (context) => {
  if (!gpu) return context.skip(reason);
  // World rows [[1, -1, 1], [0, 1, 0], [0, 0, 1]] with t = (A, 1, A): the inverse row 0 is
  // (1, 1, -1) and its offset -(A + 1 - A) = -1. Dropping it maps the origin to x = 1.125,
  // outside the triangle. The world-space reference cannot resolve vertices at 2^54.
  const A = 2 ** 54;
  const world = [1, 0, 0, 0, -1, 1, 0, 0, 1, 0, 1, 0, A, 1, A, 1];
  const query = await createInstancedBvh(gpu, { meshes: [tri(7)], instances: [{ instanceId: 4, meshId: 7, world }] });
  try {
    const rays = [ray([A, 1.125, A], [0, 0, -1])]; // Starts on the plane, at t = 0.
    const result = await packed(query, rays);
    expect(await fused(query, rays)).toEqual(result);
    const [hit] = result.hits;
    expect([hit!.instanceId, hit!.meshId, hit!.triangleId]).toEqual([4, 7, 0]);
    expect(hit!.t).toBe(0);
    expect(hit!.u).toBeCloseTo(0.125, 6);
    expect(hit!.v).toBeCloseTo(0.125, 6);
    expect(result.blocked).toEqual([1]);
  } finally {
    query.dispose();
  }
});

it('misses everything with zero instances or no meshes', async (context) => {
  if (!gpu) return context.skip(reason);
  const rays = [ray([0.25, 0.25, 2], [0, 0, -1]), ray([0, 0, 0], [1, 0, 0], 0, 3)];
  const miss = (r: Ray) => ({ t: r.tMax, u: 0, v: 0, instanceId: NONE, meshId: NONE, triangleId: NONE });
  for (const options of [{ meshes: [tri(7)], instances: [] }, { meshes: [], instances: [] }]) {
    const query = await createInstancedBvh(gpu, options);
    try {
      for (const result of [await packed(query, rays), await fused(query, rays)]) {
        expect(result.hits).toEqual(rays.map(miss));
        expect(result.blocked).toEqual([0, 0]);
      }
    } finally {
      query.dispose();
    }
  }
});

it('packs the tables: 96-byte records in input order holding the f32 inverse, mesh tables once per meshId', async (context) => {
  if (!gpu) return context.skip(reason);
  const { meshes, instances } = randomScene(91);
  const query = await createInstancedBvh(gpu, { meshes, instances });
  try {
    const { topNodes, instances: records, meshNodes, triangles } = query.tables;
    const triangleCount = meshes.reduce((n, m) => n + m.indices.length / 3, 0);
    expect(records.size).toBe(96 * instances.length);
    expect(triangles.size).toBe(48 * triangleCount);
    // A binary tree with at most one instance per leaf; 32-byte nodes.
    expect(topNodes.size % 32).toBe(0);
    expect(topNodes.size).toBeLessThanOrEqual(32 * (2 * instances.length - 1));
    expect(meshNodes.size % 32).toBe(0);
    const bytes = await records.read();
    const f = new Float32Array(bytes);
    const u = new Uint32Array(bytes);
    instances.forEach((instance, i) => {
      expect([u[24 * i + 16], u[24 * i + 17]]).toEqual([instance.instanceId, instance.meshId]);
      const world = Float32Array.from(instance.world ?? translate(0, 0, 0));
      const inverse = f.subarray(24 * i, 24 * i + 16);
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) sum += inverse[4 * k + r]! * world[4 * c + k]!;
          expect(Math.abs(sum - Number(r === c))).toBeLessThan(1e-4);
        }
    });
  } finally {
    query.dispose();
  }
});

it('agrees with the world-space reference: packed and fused, closest and any, before and after motion', async (context) => {
  if (!gpu) return context.skip(reason);
  const { meshes, instances, makeRays, affine } = randomScene(172);
  const query = await createInstancedBvh(gpu, { meshes, instances });
  try {
    const meshBytes = [await query.tables.meshNodes.read(), await query.tables.triangles.read()];
    const check = async (current: readonly Instance[]) => {
      const rays = makeRays(current);
      const a = await packed(query, rays);
      const b = await fused(query, rays);
      expect(b).toEqual(a);
      const { failures, ambiguous, hitCount } = disagreements(a, rays, meshes, current);
      expect(failures).toEqual([]);
      // Enough hits to mean something, and few rays excused as f32-ambiguous.
      expect(hitCount).toBeGreaterThan(200);
      expect(ambiguous).toBeLessThan(rays.length * 0.03);
    };
    await check(instances);

    // Move every solid instance, including reflected and sheared ones, far beyond its old bounds.
    const moved = instances.map((instance, i) => {
      if (instance.meshId === 8) return instance;
      const world = affine(i % 2 === 1);
      world[12] = world[12]! + 9;
      return { ...instance, world };
    });
    const writes = Object.fromEntries(
      (Object.keys(query.tables) as (keyof Query['tables'])[]).map((name) => [name, vi.spyOn(query.tables[name] as StorageBuffer, 'write')]),
    );
    query.set({ transforms: moved.filter((m) => m.world).map(({ instanceId, world }) => ({ instanceId, world: world! })) });
    expect(writes.meshNodes).not.toHaveBeenCalled();
    expect(writes.triangles).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    await check(moved);
    expect([await query.tables.meshNodes.read(), await query.tables.triangles.read()]).toEqual(meshBytes);
  } finally {
    query.dispose();
  }
});

it('moves a part: the pick and the occlusion follow it with the same instance ID', async (context) => {
  if (!gpu) return context.skip(reason);
  const instances: Instance[] = [
    { instanceId: 41, meshId: 7 },
    { instanceId: 42, meshId: 7, world: translate(3, 0, 0) },
  ];
  const query = await createInstancedBvh(gpu, { meshes: [tri(7)], instances });
  try {
    const rays = [ray([0.25, 0.25, 2], [0, 0, -1]), ray([6.25, 0.25, 2], [0, 0, -1]), ray([3.25, 0.25, 2], [0, 0, -1])];
    const before = await packed(query, rays);
    expect(before.hits.map((h) => h.instanceId)).toEqual([41, NONE, 42]);
    expect(before.blocked).toEqual([1, 0, 1]);
    query.set({ transforms: [] }); // empty update: no-op
    query.set({ transforms: [{ instanceId: 41, world: translate(6, 0, 0) }] });
    const after = await packed(query, rays);
    expect(after.hits.map((h) => h.instanceId)).toEqual([NONE, 41, 42]);
    expect(after.blocked).toEqual([0, 1, 1]);
    expect(after.hits[1]).toEqual({ t: 2, u: 0.25, v: 0.25, instanceId: 41, meshId: 7, triangleId: 0 });
    // A rejected update applies nothing, even its valid entries.
    expect(() =>
      query.set({ transforms: [{ instanceId: 41, world: translate(0, 0, 0) }, { instanceId: 43, world: translate(0, 0, 0) }] }),
    ).toThrow(RangeError);
    expect((await packed(query, rays)).hits.map((h) => h.instanceId)).toEqual([NONE, 41, 42]);
  } finally {
    query.dispose();
  }
});

it('writes only the first count records and encodes nothing for zero rays', async (context) => {
  if (!gpu) return context.skip(reason);
  const query = await createInstancedBvh(gpu, { meshes: [tri(7)], instances: [{ instanceId: 41, meshId: 7 }] });
  try {
    const r = ray([0.25, 0.25, 2], [0, 0, -1]);
    const rays = upload(packRays([r, r, r]));
    const sentinel = new Uint32Array(18).fill(0xabababab);
    const hits = upload(sentinel, 'read-write');
    const blocked = upload(new Uint32Array(3).fill(7), 'read-write');
    frame(gpu, (f) => {
      query.encode(f, { rays, hits, count: 0 });
      query.encode(f, { mode: 'any', rays, blocked, count: 0 });
    });
    expect(new Uint32Array(await hits.read())).toEqual(sentinel);
    expect([...new Uint32Array(await blocked.read())]).toEqual([7, 7, 7]);
    frame(gpu, (f) => {
      query.encode(f, { rays, hits, count: 2 });
      query.encode(f, { mode: 'any', rays, blocked, count: 1 });
    });
    const out = await hits.read();
    expect(decode(out, 2).map((h) => h.instanceId)).toEqual([41, 41]);
    expect([...new Uint32Array(out).subarray(12)]).toEqual([...sentinel.subarray(12)]);
    expect([...new Uint32Array(await blocked.read())]).toEqual([1, 7, 7]);
  } finally {
    query.dispose();
  }
});
