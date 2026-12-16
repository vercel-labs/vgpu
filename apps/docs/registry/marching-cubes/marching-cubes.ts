import { compute, storage, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { createBlellochScan } from '../blelloch-scan/blelloch-scan';
import { marchingCubesCases } from './cases';
import classifyShader from './passes/classify.wgsl';
import emitShader from './passes/emit.wgsl';

export interface MarchingCubesOptions {
  /** Sample counts, not cell counts. Recreate the extractor to resize. */
  readonly size: readonly [number, number, number];
  readonly isoLevel?: number;
}

export interface MarchingCubes {
  /** Triangle list, vec4f(x,y,z,1) in grid units. Only the prefix in indirect is valid. */
  readonly vertices: StorageBuffer;
  /** drawIndirect arguments [vertexCount, 1, 0, 0]. */
  readonly indirect: StorageBuffer;
  set(options: { isoLevel: number }): void;
  encode(frame: Frame, field: StorageBuffer): void;
  dispose(): void;
}

function level(value: number) {
  if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value))) throw new RangeError('marchingCubes: expected a finite f32 isoLevel');
  return Math.fround(value);
}

export async function createMarchingCubes(gpu: Gpu, options: MarchingCubesOptions): Promise<MarchingCubes> {
  const size = [...options.size];
  if (size.length !== 3 || size.some(n => !Number.isInteger(n) || n < 2)) {
    throw new RangeError('marchingCubes: size must be three integer sample counts >= 2');
  }
  let isoLevel = level(options.isoLevel ?? 0);
  const cells = size.reduce((n, axis) => n * (axis - 1), 1);
  const bytes = size.reduce((n, axis) => n * axis, 4);
  const groups = Math.ceil(cells / 64);
  const limits = gpu.gpu.limits;
  if (cells * 192 > Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize) || groups > limits.maxComputeWorkgroupsPerDimension) {
    throw new RangeError('marchingCubes: size exceeds device storage or dispatch limits');
  }
  const scan = await createBlellochScan(gpu, { maxCount: cells });
  const cleanup = [() => scan.dispose()];
  function allocate(length: number, indirect = false) {
    const buffer = storage(gpu, length, { indirect });
    cleanup.push(() => (buffer as StorageBuffer & { destroy?: () => void }).destroy?.());
    return buffer;
  }
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  function checkLive() {
    if (!cleanup.length) throw new Error('marchingCubes: called after dispose');
  }
  try {
    const table = marchingCubesCases();
    const cases = allocate(table.byteLength);
    cases.write(table);
    const rows = allocate(cells * 4);
    const counts = allocate(cells * 4);
    const offsets = allocate(cells * 4);
    const vertices = allocate(cells * 192);
    const indirect = allocate(16, true);
    const classify = compute(gpu, classifyShader, { label: 'marching-cubes-classify', set: { cases, rows, counts } });
    cleanup.push(() => classify.dispose());
    const emit = compute(gpu, emitShader, { label: 'marching-cubes-emit', set: { cases, rows, offsets, vertices, args: indirect } });
    cleanup.push(() => emit.dispose());
    await Promise.all([classify.compile(), emit.compile()]);
    return {
      vertices, indirect, dispose,
      set(options) {
        checkLive();
        isoLevel = level(options.isoLevel);
      },
      encode(frame, field) {
        checkLive();
        if (field === vertices || field === indirect) throw new RangeError('marchingCubes: field must not alias an output');
        if (!field || !(field.size >= bytes)) throw new RangeError('marchingCubes: field too small');
        const bindings = { grid: { size, isoLevel }, field };
        classify.set(bindings);
        emit.set(bindings);
        frame.computePass({ label: 'marching-cubes-classify' }, pass => pass.dispatch(classify, groups));
        scan.encode(frame, counts, offsets);
        frame.computePass({ label: 'marching-cubes-emit' }, pass => pass.dispatch(emit, groups));
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
