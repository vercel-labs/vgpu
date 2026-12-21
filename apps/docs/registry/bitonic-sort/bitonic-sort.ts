import { compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import stepShader from './passes/step.wgsl';

export { bitonicSortCpu } from './reference';

/** CPU twins for inspecting individual comparators; the reference sort uses neither. */
export function bitonicSortGreater(a: readonly [number, number], b: readonly [number, number]): boolean {
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

export function bitonicSortWires(lane: number, stride: number, mirror: boolean): [number, number] {
  const block = Math.floor(lane / stride) * 2 * stride;
  const offset = lane % stride;
  return [block + offset, block + (mirror ? 2 * stride - 1 - offset : stride + offset)];
}

export interface BitonicSort {
  /** Sort the first count interleaved u32 key/value pairs into a distinct buffer. */
  encode(frame: Frame, input: StorageBuffer, output: StorageBuffer): void;
  dispose(): void;
}

// Round the wire count up to a power of two: the next size after 2^23
// would need 65536 groups, one over the portable dispatch limit.
const maxCount = 2 ** 23;

export async function createBitonicSort(gpu: Gpu, { count }: { count: number }): Promise<BitonicSort> {
  if (!Number.isInteger(count) || count < 1 || count > maxCount) {
    throw new RangeError(`bitonicSort: count must be an integer from 1 to ${maxCount}.`);
  }
  const groups = Math.ceil(2 ** Math.ceil(Math.log2(count)) / 256);
  const steps: { count: number; stride: number; mirror: number; first: number }[] = [];
  // A singleton still needs the initial copy. Each later dispatch observes all
  // writes of the previous level, including those from other workgroups.
  for (let half = 1; half < Math.max(2, count); half *= 2) {
    for (let stride = half; stride >= 1; stride /= 2) {
      steps.push({ count, stride, mirror: Number(stride === half), first: Number(half === 1) });
    }
  }
  const kernel = compute(gpu, stepShader, { label: 'bitonic-sort-step' });
  try {
    await kernel.compile();
  } catch (error) {
    kernel.dispose();
    throw error;
  }
  let disposed = false;
  return {
    encode(frame, input, output) {
      if (disposed) throw new Error('bitonicSort: disposed.');
      if (input === output) throw new RangeError('bitonicSort: input and output must be distinct.');
      if (input.size < count * 8 || output.size < count * 8) {
        throw new RangeError(`bitonicSort: each buffer needs at least ${count * 8} bytes.`);
      }
      kernel.set({ source: input, sorted: output });
      frame.computePass({ label: 'bitonic-sort' }, pass => {
        for (const params of steps) {
          kernel.set({ params });
          pass.dispatch(kernel, groups);
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      kernel.dispose();
    },
  };
}
