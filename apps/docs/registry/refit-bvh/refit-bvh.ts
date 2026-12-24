import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { arrangeRefitBvh, refitBvhShape, REFIT_BVH_GAP } from './arrange';
import leavesShader from './passes/leaves.wgsl';
import refitShader from './passes/refit.wgsl';

export { arrangeRefitBvh, refitBvhShape, REFIT_BVH_GAP };

export interface RefitBvhOptions {
  /** How many items the tree holds, at most 1048576. */
  readonly count: number;
  /**
   * One `RefitBvhBounds` per item, 32 bytes. Yours: write it from the CPU, or in a compute pass before `encode`.
   */
  readonly bounds: StorageBuffer;
}
/** A tree whose boxes follow the items, and the two buffers a shader walks it with. */
export interface RefitBvh {
  /** Bind as `array<RefitBvhNode>`. */
  readonly nodes: StorageBuffer;
  /** Bind as `array<u32>`: the item in each slot, or REFIT_BVH_GAP. */
  readonly order: StorageBuffer;
  /** How many slots `order` has: a power of two, at least twice `count`. */
  readonly slots: number;
  /**
   * Choose each item's slot: from `boxes` on the CPU here and now, or an `order` that
   * `arrangeRefitBvh` made elsewhere, such as in a worker. Items may have moved since.
   */
  set(values: { boxes: Float32Array; order?: never } | { order: Uint32Array<ArrayBuffer>; boxes?: never }): void;
  /** Fit every box to the current bounds. One compute pass. */
  encode(frame: Frame): void;
  /** Free the tree's buffers and pipelines. `bounds` stays yours. */
  dispose(): void;
}

/** Make a tree for `count` items. Call `set` once before the first `encode`. */
export async function createRefitBvh(gpu: Gpu, options: RefitBvhOptions): Promise<RefitBvh> {
  const { count, bounds } = options;
  const { slots, nodes: nodeCount, levels, top } = refitBvhShape(count);
  if (!bounds || bounds.size < 32 * count) throw new RangeError(`refit-bvh: bounds needs ${32 * count} bytes for ${count} items`);
  const owned: { destroy?: () => void }[] = [], kernels: Compute[] = [];
  let ready = false, disposed = false;
  const live = () => { if (disposed) throw new Error('refit-bvh: disposed'); };
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const kernel of kernels) kernel.dispose();
    for (const buffer of owned) buffer.destroy?.();
  }
  const own = (bytes: number, access: 'read' | 'read-write') => {
    const buffer = storage(gpu, bytes, access);
    owned.push(buffer as { destroy?: () => void });
    return buffer;
  };
  try {
    const nodes = own(96 * nodeCount, 'read-write'), order = own(4 * slots, 'read'), inner = levels.slice(0, -1).reverse();
    const leaves = compute(gpu, leavesShader, { label: 'refit-bvh-leaves', set: { bounds, order, nodes }, constants: { INNER: levels.at(-1)!.first } });
    kernels.push(leaves);
    const steps = inner.map(({ first, count: size }) => {
      const kernel = compute(gpu, refitShader, { label: `refit-bvh-${size}`, set: { nodes }, constants: { FIRST: first, COUNT: size, TOP: top } });
      kernels.push(kernel);
      return { kernel, groups: Math.ceil(size / 64) };
    });
    await Promise.all(kernels.map((kernel) => kernel.compile()));
    return {
      nodes, order, slots,
      set({ boxes, order: given }) {
        live();
        if (boxes && boxes.length !== 8 * count) throw new RangeError(`refit-bvh: boxes needs ${8 * count} numbers for ${count} items`);
        const next = given ?? arrangeRefitBvh(boxes!, slots);
        if (next.length !== slots) throw new RangeError(`refit-bvh: order needs ${slots} slots`);
        order.write(next);
        ready = true;
      },
      encode(frame) {
        live();
        if (!ready) throw new Error('refit-bvh: call set before encode');
        frame.computePass((pass) => {
          pass.dispatch(leaves, Math.ceil(slots / 256));
          for (const { kernel, groups } of steps) pass.dispatch(kernel, groups);
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
