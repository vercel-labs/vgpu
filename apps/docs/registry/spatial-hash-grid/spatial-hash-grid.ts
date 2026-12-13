import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { createBlellochScan, BLELLOCH_SCAN_MAX_COUNT } from '../blelloch-scan/blelloch-scan';
import clearShader from './passes/clear.wgsl';
import countShader from './passes/count.wgsl';
import scatterShader from './passes/scatter.wgsl';

export interface SpatialHashGridOptions {
  readonly count: number;
  readonly dimensions: readonly [number, number, number];
  readonly cellSize?: number;
}
export interface SpatialHashGrid {
  readonly params: Required<Pick<SpatialHashGridOptions, 'dimensions' | 'cellSize'>>;
  readonly counts: StorageBuffer;
  readonly offsets: StorageBuffer;
  readonly indices: StorageBuffer;
  encode(frame: Frame, positions: StorageBuffer): void;
  dispose(): void;
}

export async function createSpatialHashGrid(gpu: Gpu, options: SpatialHashGridOptions): Promise<SpatialHashGrid> {
  const { count, dimensions, cellSize = 1 } = options;
  if (!Number.isInteger(count) || count < 1 || count > 8388608) throw new RangeError('count must be in 1..8388608');
  if (!Array.isArray(dimensions) || dimensions.length !== 3 || [...dimensions].some(n => !Number.isInteger(n) || n < 1))
    throw new RangeError('dimensions must be three positive integers');
  const cells = dimensions[0] * dimensions[1] * dimensions[2];
  if (cells > BLELLOCH_SCAN_MAX_COUNT) throw new RangeError('dimensions exceed scan capacity');
  if (!Number.isFinite(cellSize) || !(Math.fround(cellSize) >= 2 ** -126) || !Number.isFinite(Math.fround(cellSize)))
    throw new RangeError('cellSize must be positive normal f32');
  const grid = { dimensions: [...dimensions] as [number, number, number], cellSize };
  const scan = await createBlellochScan(gpu, { maxCount: cells });
  const buffers: StorageBuffer[] = [];
  const kernels: Compute[] = [];
  function allocate(n: number) {
    const b = storage(gpu, n * 4, 'read-write');
    buffers.push(b);
    return b;
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    scan.dispose();
    for (const kernel of kernels) kernel.dispose();
    for (const b of buffers) (b as {destroy?: () => void}).destroy?.();
  }
  try {
    const counts = allocate(cells), offsets = allocate(cells);
    const slots = allocate(count), indices = allocate(count);
    const clear = compute(gpu, clearShader, { set: { counts } });
    kernels.push(clear);
    const tally = compute(gpu, countShader, { set: { grid, counts, slots } });
    kernels.push(tally);
    const scatter = compute(gpu, scatterShader, { set: { grid, offsets, slots, indices } });
    kernels.push(scatter);
    await Promise.all(kernels.map(k => k.compile()));
    // Exercise the same row stride for ordinary grids and the 128 MiB limit.
    const rows = count > 256 ? 2 : 1;
    const groups = Math.ceil(count / (128 * rows));
    return { params: grid, counts, offsets, indices, dispose,
      encode(frame, positions) {
        if (disposed) throw new Error('spatial hash grid disposed');
        if (!(positions?.size >= count * 16) || buffers.includes(positions)) throw new RangeError('positions must contain count independent vec4f records');
        tally.set({ positions });
        scatter.set({ positions });
        frame.computePass({ label: 'grid-count' }, pass => {
          pass.dispatch(clear, Math.ceil(cells / 256));
          pass.dispatch(tally, groups, rows);
        });
        scan.encode(frame, counts, offsets);
        frame.computePass({ label: 'grid-scatter' }, pass => pass.dispatch(scatter, groups, rows));
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
