import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { init, storage, type Frame, type StorageBuffer } from 'vgpu/mock';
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
