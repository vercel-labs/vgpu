import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { buildInstancedBvh, fail, type InstancedBvhOptions, type InstancedBvhUpdate } from './build';
import shader from './passes/query.wgsl';

export type { InstancedBvhMesh, InstancedBvhInstance, InstancedBvhOptions, InstancedBvhUpdate } from './build';

export interface InstancedBvhTables<T> {
  readonly topNodes: T;
  readonly instances: T;
  readonly meshNodes: T;
  readonly triangles: T;
}
export type InstancedBvhBatch = { rays: StorageBuffer; count: number } & (
  | { mode?: 'closest'; hits: StorageBuffer; blocked?: never }
  | { mode: 'any'; blocked: StorageBuffer; hits?: never }
);
export interface InstancedBvh {
  /** Borrowed, read-only bindings for custom traversal. Records follow input order, not ID order. */
  readonly tables: InstancedBvhTables<StorageBuffer>;
  /** Publish before encoding readers. Submit all readers before changing transforms again. */
  set(update: InstancedBvhUpdate): void;
  /** Append one query pass to the caller's frame. The caller owns both batch buffers. */
  encode(frame: Frame, batch: InstancedBvhBatch): void;
  dispose(): void;
}

export async function createInstancedBvh(gpu: Gpu, options: InstancedBvhOptions): Promise<InstancedBvh> {
  const limits = gpu.gpu.limits;
  if (limits.maxStorageBuffersPerShaderStage < 6) fail('requires six storage buffers per compute stage');
  const limit = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
  const { topNodes, instances, meshNodes, triangles, update: rebuild } = buildInstancedBvh(options, limit);
  const buffers: (StorageBuffer & { destroy?: () => void })[] = [];
  let kernel: Compute | undefined;
  let disposed = false;
  function upload(data: Uint32Array<ArrayBuffer>) {
    const buffer = storage(gpu, data.byteLength, 'read');
    buffers.push(buffer);
    buffer.write(data);
    return buffer;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    kernel?.dispose();
    for (const buffer of buffers) buffer.destroy?.();
  }
  function checkLive() {
    if (disposed) throw new Error('instanced-bvh: disposed');
  }
  try {
    const tables = Object.freeze({
      topNodes: upload(topNodes), instances: upload(instances),
      meshNodes: upload(meshNodes), triangles: upload(triangles),
    });
    const query = compute(gpu, shader, { label: 'instanced-bvh', set: { ...tables } });
    kernel = query;
    await query.compile();
    return {
      tables,
      set(update) {
        checkLive();
        if (!rebuild(update)) return;
        tables.instances.write(instances);
        tables.topNodes.write(topNodes);
      },
      encode(frame, batch) {
        checkLive();
        if (!batch) fail('batch is required');
        const { count, rays, mode = 'closest' } = batch;
        if (mode !== 'closest' && mode !== 'any') fail('mode must be closest or any');
        const shadow = mode === 'any';
        const output = shadow ? batch.blocked : batch.hits;
        const name = shadow ? 'blocked' : 'hits';
        const maxAxis = limits.maxComputeWorkgroupsPerDimension;
        if (!Number.isSafeInteger(count) || count < 0 || count > Math.min(0xffffffff, 64 * maxAxis * maxAxis)) {
          fail('count must be a nonnegative integer within the device dispatch limit');
        }
        if (rays && rays === output) fail(`rays and ${name} must not alias`);
        if (buffers.includes(rays)) fail('rays must not alias a scene table');
        if (rays && rays.size % 4 !== 0) fail('rays size must be a multiple of 4 bytes');
        if (output && output.size % 4 !== 0) fail(`${name} size must be a multiple of 4 bytes`);
        if (!rays || rays.size < 32 * count) fail(`rays needs ${32 * count} bytes for ${count} rays`);
        const bytes = count * (shadow ? 4 : 24);
        if (!output || output.size < bytes) fail(`${name} needs ${bytes} bytes for ${count} rays`);
        if (rays.size > limit || output.size > limit) fail(`rays or ${name} exceeds the binding limit`);
        if (output.access !== 'read-write') fail(`${name} must be writable`);
        if ((shadow ? batch.hits : batch.blocked) !== undefined) fail(`expected only ${name} for ${mode}`);
        if (!count) return;
        query.set({ rays, results: output, batch: { count, shadow: Number(shadow) } });
        const groups = Math.ceil(count / 64);
        const rows = Math.ceil(groups / maxAxis);
        frame.computePass((pass) => {
          if (rows === 1) pass.dispatch(query, groups);
          else pass.dispatch(query, Math.ceil(groups / rows), rows);
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
