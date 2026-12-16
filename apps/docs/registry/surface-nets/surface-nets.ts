import { compute, storage, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { createBlellochScan } from '../blelloch-scan/blelloch-scan';
import classifyShader from './passes/classify.wgsl';
import verticesShader from './passes/vertices.wgsl';
import relaxShader from './passes/relax.wgsl';
import facesShader from './passes/faces.wgsl';

export { surfaceNetsCpu } from './reference';

export interface SurfaceNetsOptions {
  readonly size: readonly [number, number, number];
  readonly iterations?: number;
}

export interface SurfaceNets {
  readonly positions: StorageBuffer;
  readonly indices: StorageBuffer;
  readonly vertexCount: StorageBuffer;
  readonly indexCount: StorageBuffer;
  set(options: { iterations: number }): void;
  encode(frame: Frame, mask: StorageBuffer): void;
  dispose(): void;
}

function checkedIterations(value: number) {
  if (!Number.isInteger(value) || value < 0 || value > 64)
    throw new RangeError('surfaceNets: iterations must be an integer in [0,64]');
  return value;
}

/** Two exclusive scans reserve independent, deterministic vertex and index ranges. */
export async function createSurfaceNets(gpu: Gpu, options: SurfaceNetsOptions): Promise<SurfaceNets> {
  const { size } = options;
  if (size.length !== 3 || !size.every((n) => Number.isInteger(n) && n >= 2)) {
    throw new RangeError('surfaceNets: size requires three sample counts of at least two');
  }
  const [x, y, z] = size;
  const bytes = x * y * z * 4;
  const count = (x - 1) * (y - 1) * (z - 1);
  // Up to three quads per cell, six u32 indices each; stay under 128 MiB.
  if (count > Math.floor(2 ** 27 / 72)) throw new RangeError('surfaceNets: size exceeds index capacity');
  let iterations = checkedIterations(options.iterations ?? 4);
  const grid = { size: [x - 1, y - 1, z - 1], count };
  const groups = Math.ceil(count / 64);
  const cleanup: (() => void)[] = [];
  function own<T extends { dispose(): void }>(value: T) {
    cleanup.push(() => value.dispose());
    return value;
  }
  const buffers = new Set<StorageBuffer>();
  function allocate(stride: number) {
    const buffer = storage(gpu, count * stride, 'read-write');
    buffers.add(buffer);
    cleanup.push(() => (buffer as StorageBuffer & { destroy?: () => void }).destroy?.());
    return buffer;
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const release of cleanup.reverse()) release();
  }
  try {
    const vertexScan = own(await createBlellochScan(gpu, { maxCount: count, label: 'surface-nets-vertices' }));
    const indexScan = own(await createBlellochScan(gpu, { maxCount: count, label: 'surface-nets-indices' }));
    const flags = allocate(4),
      ranks = allocate(4),
      lengths = allocate(4),
      offsets = allocate(4);
    const positions = allocate(16),
      indices = allocate(72);
    const classify = own(compute(gpu, classifyShader, { set: { grid, flags, lengths } }));
    const vertices = own(compute(gpu, verticesShader, { set: { grid, flags, ranks, positions } }));
    const sweeps = [0, 1].map((parity) =>
      own(
        compute(gpu, relaxShader, {
          set: { sweep: { size: grid.size, parity }, flags, ranks, positions },
        }),
      ),
    );
    const faces = own(compute(gpu, facesShader, { set: { grid, ranks, offsets, indices } }));
    await Promise.all([classify, vertices, ...sweeps, faces].map((k) => k.compile()));
    return {
      positions,
      indices,
      vertexCount: vertexScan.total,
      indexCount: indexScan.total,
      set(next) {
        if (disposed) throw new Error('surfaceNets: disposed');
        iterations = checkedIterations(next.iterations);
      },
      encode(frame, mask) {
        if (disposed) throw new Error('surfaceNets: disposed');
        if (!mask || !(mask.size >= bytes) || buffers.has(mask))
          throw new RangeError(`surfaceNets: separate mask of at least ${bytes} bytes required`);
        classify.set({ mask });
        faces.set({ mask });
        frame.computePass({ label: 'surface-nets-classify' }, (pass) => pass.dispatch(classify, groups));
        vertexScan.encode(frame, flags, ranks);
        indexScan.encode(frame, lengths, offsets);
        frame.computePass({ label: 'surface-nets-mesh' }, (pass) => {
          pass.dispatch(vertices, groups);
          for (let i = 0; i < iterations; i++) for (const sweep of sweeps) pass.dispatch(sweep, groups);
          pass.dispatch(faces, groups);
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
