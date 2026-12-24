import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { init, storage, type Frame, type StorageBuffer } from 'vgpu/mock';
import { buildInstancedBvh } from './build';
import { createInstancedBvh, type InstancedBvhOptions } from './instanced-bvh';

// Contract checks that need no native output: input validation, publication and batch rules.
// Ray results are checked on a real GPU in gpu.test.ts.

type Gpu = Awaited<ReturnType<typeof init>>;
let gpu: Gpu;
beforeEach(async () => {
  gpu = await init();
});
afterEach(() => gpu.dispose());

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const tri = (meshId: number) => ({
  meshId,
  positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
  indices: Uint32Array.of(0, 1, 2),
});
const scene = (): InstancedBvhOptions => ({ meshes: [tri(7)], instances: [{ instanceId: 41, meshId: 7 }] });
const withWorld = (world: number[]): InstancedBvhOptions => ({ meshes: [tri(7)], instances: [{ instanceId: 41, meshId: 7, world }] });
const at = (i: number, value: number) => Object.assign(identity(), { [i]: value });

/** Records compute passes and dispatches instead of encoding them. */
function recordingFrame() {
  const passes: { dispatches: number[][] }[] = [];
  const frame = {
    computePass(options: unknown, body?: (pass: unknown) => void) {
      const run = (typeof options === 'function' ? options : body) as (pass: unknown) => void;
      const pass = { dispatches: [] as number[][] };
      passes.push(pass);
      run({ dispatch: (_kernel: unknown, ...counts: unknown[]) => pass.dispatches.push(counts as number[]) });
    },
  };
  return { frame: frame as unknown as Frame, passes };
}

it('rejects invalid scenes with a RangeError naming instanced-bvh and the field', async () => {
  const cases: [string, unknown][] = [
    ['options|meshes', undefined],
    ['meshes', { meshes: 'x', instances: [] }],
    ['instances', { meshes: [], instances: 'x' }],
    ['meshId', { meshes: [tri(-1)], instances: [] }],
    ['meshId', { meshes: [tri(1.5)], instances: [] }],
    ['meshId', { meshes: [tri(0xffffffff)], instances: [] }],
    ['meshId', { meshes: [tri(7), tri(7)], instances: [] }],
    ['positions', { meshes: [{ ...tri(7), positions: [0, 0, 0, 1, 0, 0, 0, 1, 0] }], instances: [] }],
    ['positions', { meshes: [{ ...tri(7), positions: Float32Array.of(0, 0, 0, 1) }], instances: [] }],
    ['positions', { meshes: [{ ...tri(7), positions: Float32Array.of(0, 0, NaN, 1, 0, 0, 0, 1, 0) }], instances: [] }],
    ['indices', { meshes: [{ ...tri(7), indices: Uint32Array.of(0, 1, 3) }], instances: [] }],
    ['indices', { meshes: [{ ...tri(7), indices: Uint32Array.of(0, 1) }], instances: [] }],
    ['indices', { meshes: [{ ...tri(7), indices: [0, 1, 2] }], instances: [] }],
    ['meshes', { meshes: [null], instances: [] }],
    ['meshes', { meshes: [tri(7), , tri(8)], instances: [] }], // sparse
    ['instances', { meshes: [tri(7)], instances: [null] }],
    ['instances', { meshes: [tri(7)], instances: [{ instanceId: 1, meshId: 7 }, , { instanceId: 2, meshId: 7 }] }], // sparse
    ['instanceId', { meshes: [tri(7)], instances: [{ instanceId: 0xffffffff, meshId: 7 }] }],
    ['instanceId', { meshes: [tri(7)], instances: [{ instanceId: -1, meshId: 7 }] }],
    ['instanceId', { meshes: [tri(7)], instances: [{ instanceId: 3, meshId: 7 }, { instanceId: 3, meshId: 7 }] }],
    ['meshId', { meshes: [tri(7)], instances: [{ instanceId: 3, meshId: 8 }] }],
    ['world', withWorld(identity().slice(0, 15))],
    ['world', withWorld(at(3, 0.5))], // projective row
    ['world', withWorld(at(15, 2))],
    ['world', withWorld(at(0, 0))], // singular
    ['world', withWorld(at(12, NaN))],
    ['world', withWorld(at(12, 1e39))], // finite in f64, infinite in f32
    ['world', withWorld(Object.assign(identity(), { 0: 13000000, 4: 13000001, 1: 13000003, 5: 13000004 }))], // f32 inverse is singular
    ['world', withWorld(Object.assign(identity(), { 0: 1e-39, 5: 1e-39, 10: 1e-39 }))], // f32 inverse overflows
    ['world', withWorld(Object.assign(identity(), { 0: 3e38, 5: 3e38, 12: 2e38 }))], // world bounds overflow f32
  ];
  for (const [field, options] of cases) {
    const error = await createInstancedBvh(gpu, options as InstancedBvhOptions).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error, `${field}: ${JSON.stringify(options, (_, v) => (ArrayBuffer.isView(v) ? [...(v as Float32Array)] : v))}`).toBeInstanceOf(RangeError);
    expect((error as Error).message).toMatch(/instanced-bvh/);
    expect((error as Error).message).toMatch(new RegExp(`(?:${field})`));
  }
});

it('accepts reflection, shear, nonuniform scale, empty geometry, shared ID numbers and the ID range ends', async () => {
  const shearReflect = [-2, 0, 0, 0, 0.5, 0.25, 0, 0, 0.3, 0.1, 3, 0, 4, -1, 2, 1];
  const options: InstancedBvhOptions = {
    meshes: [tri(0xfffffffe), tri(0), { meshId: 5, positions: new Float32Array(), indices: new Uint32Array() }],
    instances: [
      { instanceId: 0xfffffffe, meshId: 0xfffffffe, world: shearReflect },
      { instanceId: 0, meshId: 0, world: new Float32Array(identity()) },
      { instanceId: 5, meshId: 5 },
    ],
  };
  const before = JSON.stringify(options, (_, v) => (ArrayBuffer.isView(v) ? [...(v as Float32Array)] : v));
  const query = await createInstancedBvh(gpu, options);
  query.dispose();
  expect(JSON.stringify(options, (_, v) => (ArrayBuffer.isView(v) ? [...(v as Float32Array)] : v))).toBe(before);
  for (const empty of [{ meshes: [], instances: [] }, { meshes: [tri(1)], instances: [] }]) {
    (await createInstancedBvh(gpu, empty)).dispose();
  }
});

it('publishes transforms and top-level bounds only, after validating the whole update', async () => {
  const query = await createInstancedBvh(gpu, {
    meshes: [tri(7)],
    instances: [{ instanceId: 41, meshId: 7 }, { instanceId: 42, meshId: 7 }],
  });
  const writes = Object.fromEntries(
    Object.entries(query.tables).map(([name, buffer]) => [name, vi.spyOn(buffer as StorageBuffer, 'write')]),
  );
  const total = () => Object.values(writes).reduce((n, spy) => n + spy.mock.calls.length, 0);
  const moved = at(12, 3);
  for (const [field, update] of [
    ['transforms|update', undefined],
    ['transforms', { transforms: 'x' }],
    ['instanceId', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 43, world: moved }] }],
    ['instanceId', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 41, world: moved }] }],
    ['world', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 42 }] }],
    ['world', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 42, world: at(7, 1) }] }],
    ['world', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 42, world: at(10, 0) }] }],
    ['world', { transforms: [{ instanceId: 41, world: moved }, { instanceId: 42, world: at(13, Infinity) }] }],
  ] as const) {
    expect(() => query.set(update as never), field).toThrow(RangeError);
    expect(() => query.set(update as never)).toThrow(new RegExp(`instanced-bvh.*(?:${field})|(?:${field}).*instanced-bvh`));
  }
  expect(total()).toBe(0);
  query.set({ transforms: [] });
  expect(total()).toBe(0);
  query.set({ transforms: [{ instanceId: 42, world: moved }, { instanceId: 41, world: identity() }] });
  expect(writes.meshNodes).not.toHaveBeenCalled();
  expect(writes.triangles).not.toHaveBeenCalled();
  expect(writes.instances).toHaveBeenCalled();
  expect(writes.topNodes).toHaveBeenCalled();
  query.dispose();
});

it('stores the complete inverse with a high/low translation and no forward translation', () => {
  // Rotated, sheared and scaled, far from the origin.
  const world = [0, 3, 0, 0, -1, 0, 0.5, 0, 0, 0, 2, 0, 1e7, -3e6, 2e7, 1];
  const records = buildInstancedBvh(withWorld(world), 2 ** 31).instances;
  const f = new Float32Array(records.buffer);
  expect(records.length).toBe(24); // 96 bytes
  // The shader uses these zero bits as an optimization barrier: they must be +0.
  expect([records[3], records[7], records[11], f[15]]).toEqual([0, 0, 0, 1]);
  for (let row = 0; row < 3; row++) {
    // Products of f32 values are exact in f64, so this is -B t for the stored linear part B.
    const exact = -(f[row]! * world[12]! + f[4 + row]! * world[13]! + f[8 + row]! * world[14]!);
    const [high, low] = [f[12 + row]!, f[21 + row]!];
    expect(high).toBe(Math.fround(exact));
    expect(Math.abs(high + low - exact)).toBeLessThanOrEqual(2 ** -45 * Math.abs(exact));
    expect(Math.abs(low)).toBeLessThan(1);
  }
  expect(f[0]! * world[0]! + f[4]! * world[1]! + f[8]! * world[2]!).toBeCloseTo(1, 6);
});

it('keeps the inverse translation when its products cancel in f64', () => {
  // Inverse row (1, 1, -1) and t = (A, 1, A): the offset is -(A + 1 - A) = -1, but in
  // f64 A + 1 rounds to A when A = 2^54.
  const A = 2 ** 54;
  const world = [1, 0, 0, 0, -1, 1, 0, 0, 1, 0, 1, 0, A, 1, A, 1];
  const f = new Float32Array(buildInstancedBvh(withWorld(world), 2 ** 31).instances.buffer);
  expect([f[0], f[4], f[8]]).toEqual([1, 1, -1]);
  expect(f[12]).toBe(-1);
  expect(f[21] === 0).toBe(true); // Either signed zero.
  expect([f[13]! + f[22]!, f[14]! + f[23]!]).toEqual([-1, -A]);
});

/** Input slots of the leaves in the preorder subtree rooted at node `index`. */
function slotsUnder(nodes: Uint32Array, index: number) {
  const end = nodes[8 * index + 7] ? index + 1 : nodes[8 * index + 3]!;
  const slots: number[] = [];
  for (let i = index; i < end; i++) if (nodes[8 * i + 7]) slots.push(nodes[8 * i + 3]!);
  return slots.sort((a, b) => a - b);
}

it('rebuilds the top-level tree after instances cross, matching a fresh build byte for byte', async () => {
  const placed = (xs: number[]): InstancedBvhOptions => ({
    meshes: [tri(7)],
    instances: xs.map((x, slot) => ({ instanceId: 40 + slot, meshId: 7, world: at(12, x) })),
  });
  const query = await createInstancedBvh(gpu, placed([0, 10, 20, 30]));
  const published: Record<string, Uint32Array[]> = {};
  for (const [name, buffer] of Object.entries(query.tables)) {
    published[name] = [];
    vi.spyOn(buffer as StorageBuffer, 'write').mockImplementation((data) => {
      published[name]!.push(new Uint32Array((data as Uint32Array).slice()));
    });
  }
  const allocate = vi.spyOn(gpu.device, 'createBuffer');
  const initial = buildInstancedBvh(placed([0, 10, 20, 30]), 2 ** 31).topNodes;
  expect([slotsUnder(initial, 1), slotsUnder(initial, initial[8 + 3]!)]).toEqual([[0, 1], [2, 3]]);

  // Slot 0 crosses all others, then slot 3 crosses back over slot 1.
  const steps: [number[], number[][]][] = [
    [[40, 10, 20, 30], [[1, 2], [0, 3]]],
    [[40, 10, 20, 5], [[1, 2, 3], [0]]],
  ];
  for (const [xs, halves] of steps) {
    query.set({ transforms: xs.map((x, slot) => ({ instanceId: 40 + slot, world: at(12, x) })) });
    const top = published.topNodes!.at(-1)!;
    const fresh = buildInstancedBvh(placed(xs), 2 ** 31);
    expect([slotsUnder(top, 1), slotsUnder(top, top[8 + 3]!)]).toEqual(halves);
    expect(top).toEqual(fresh.topNodes);
    expect(published.instances!.at(-1)).toEqual(fresh.instances);
  }
  expect(published.topNodes).toHaveLength(2);
  expect(published.meshNodes).toEqual([]);
  expect(published.triangles).toEqual([]);
  expect(allocate).not.toHaveBeenCalled();
  query.dispose();
});

it('parts a wide floor from the small things standing on it at the first split', () => {
  const instances = Array.from({ length: 9 }, (_, slot) => ({
    instanceId: slot,
    meshId: 7,
    // The floor is slot 4, in the middle of the list and of the scene.
    world: slot === 4 ? at(0, 400) : at(12, slot * 3 - 12),
  }));
  const { topNodes } = buildInstancedBvh({ meshes: [tri(7)], instances }, 2 ** 31);
  const halves = [slotsUnder(topNodes, 1), slotsUnder(topNodes, topNodes[8 + 3]!)].map((half) => half.length);
  expect(Math.min(...halves)).toBe(1);
  expect(topNodes.length / 8).toBe(17);
});

it('checks batches before encoding: one compute pass per batch, none for zero rays', async () => {
  const query = await createInstancedBvh(gpu, scene());
  const rays = storage(gpu, 64, 'read');
  const hits = storage(gpu, 48, 'read-write');
  const blocked = storage(gpu, 8, 'read-write');
  const { frame, passes } = recordingFrame();
  const bad: [RegExp, object][] = [
    [/rays/, { rays: storage(gpu, 32, 'read'), hits, count: 2 }],
    [/hits needs 72 bytes for 3 rays/, { rays: storage(gpu, 96, 'read'), hits, count: 3 }],
    [/blocked/, { mode: 'any', rays, blocked: storage(gpu, 4, 'read-write'), count: 2 }],
    [/hits/, { rays, hits: storage(gpu, 48, 'read'), count: 2 }], // not writable
    [/blocked/, { mode: 'any', rays, blocked: storage(gpu, 8, 'read'), count: 2 }],
    [/alias|same|distinct/, { rays: hits, hits, count: 1 }],
    [/alias|same|distinct/, { mode: 'any', rays: blocked, blocked, count: 1 }],
    [/blocked/, { mode: 'any', rays, hits, count: 1 }],
    [/hits/, { rays, blocked, count: 1 }],
    [/hits|blocked/, { mode: 'closest', rays, hits, blocked, count: 1 }],
    [/mode/, { mode: 'first', rays, hits, count: 1 }],
    [/count/, { rays, hits, count: -1 }],
    [/count/, { rays, hits, count: 1.5 }],
    [/count/, { rays, hits, count: NaN }],
    [/count/, { rays, hits }],
  ];
  for (const [message, batch] of bad) {
    expect(() => query.encode(frame, batch as never), String(message)).toThrow(RangeError);
    expect(() => query.encode(frame, batch as never)).toThrow(message);
    expect(() => query.encode(frame, batch as never)).toThrow(/instanced-bvh/);
  }
  expect(passes).toEqual([]);
  query.encode(frame, { rays, hits, count: 0 });
  query.encode(frame, { mode: 'any', rays, blocked, count: 0 });
  expect(passes).toEqual([]);
  query.encode(frame, { rays, hits, count: 2 });
  query.encode(frame, { mode: 'closest', rays, hits, count: 1 });
  query.encode(frame, { mode: 'any', rays, blocked, count: 2 });
  expect(passes.map((p) => p.dispatches.length)).toEqual([1, 1, 1]);
  query.dispose();
});

it('rejects unaligned ray and result buffers, naming the field', async () => {
  const query = await createInstancedBvh(gpu, scene());
  const { frame, passes } = recordingFrame();
  const bad: [RegExp, object][] = [
    [/rays size.*4/, { rays: storage(gpu, 33, 'read'), hits: storage(gpu, 24, 'read-write'), count: 1 }],
    [/hits size.*4/, { rays: storage(gpu, 32, 'read'), hits: storage(gpu, 26, 'read-write'), count: 1 }],
    [/blocked size.*4/, { mode: 'any', rays: storage(gpu, 32, 'read'), blocked: storage(gpu, 6, 'read-write'), count: 1 }],
  ];
  for (const [message, batch] of bad) {
    expect(() => query.encode(frame, batch as never)).toThrow(RangeError);
    expect(() => query.encode(frame, batch as never)).toThrow(message);
  }
  expect(passes).toEqual([]);
  query.dispose();
});

it('dispatches large batches in two dimensions within the device limit', async () => {
  const maxAxis = 2;
  Object.defineProperty(gpu.gpu, 'limits', {
    value: { ...(gpu.gpu.limits as object), maxComputeWorkgroupsPerDimension: maxAxis },
  });
  const query = await createInstancedBvh(gpu, scene());
  const count = 193; // Four workgroups on a device limited to two per axis.
  const { frame, passes } = recordingFrame();
  query.encode(frame, { rays: storage(gpu, 32 * count, 'read'), hits: storage(gpu, 24 * count, 'read-write'), count });
  expect(passes.map((p) => p.dispatches)).toEqual([[[2, 2]]]);
  query.dispose();
});

it('releases every allocated table if pipeline compilation fails', async () => {
  const create = gpu.device.createBuffer.bind(gpu.device);
  const releases: ReturnType<typeof vi.fn>[] = [];
  vi.spyOn(gpu.device, 'createBuffer').mockImplementation((descriptor) => {
    const buffer = create(descriptor);
    if (descriptor.usage.includes('storage')) {
      const release = vi.fn();
      buffer.onDestroy(release);
      releases.push(release);
    }
    return buffer;
  });
  vi.spyOn(gpu.gpu, 'createComputePipelineAsync').mockRejectedValueOnce(new Error('compile failed'));
  await expect(createInstancedBvh(gpu, scene())).rejects.toThrow();
  expect(releases).toHaveLength(4);
  for (const release of releases) expect(release).toHaveBeenCalledOnce();
});

it('throws a plain Error after disposal; dispose is idempotent', async () => {
  const query = await createInstancedBvh(gpu, scene());
  const rays = storage(gpu, 32, 'read');
  const hits = storage(gpu, 24, 'read-write');
  const { frame, passes } = recordingFrame();
  query.dispose();
  query.dispose();
  for (const call of [
    () => query.set({ transforms: [] }),
    () => query.set({ transforms: [{ instanceId: 41, world: identity() }] }),
    () => query.encode(frame, { rays, hits, count: 1 }),
  ]) {
    expect(call).toThrow(/instanced-bvh/);
    expect(call).toThrow(Error);
    try {
      call();
    } catch (error) {
      expect(error).not.toBeInstanceOf(RangeError);
    }
  }
  expect(passes).toEqual([]);
});
