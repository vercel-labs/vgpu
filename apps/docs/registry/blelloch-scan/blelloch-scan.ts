/**
 * Prefix sums of u32 values in storage buffers on the GPU (Blelloch, "Prefix Sums and Their
 * Applications", 1990): the factory that wires the passes of `passes/`. The caller owns the frame:
 * `encode(frame, input, output, count)` adds the passes where it is called and never submits.
 *
 *   exclusive (default): output[i] = input[0] + ... + input[i - 1], output[0] = 0
 *   inclusive:           output[i] = input[0] + ... + input[i]
 *   total[0] = input[0] + ... + input[count - 1]; every sum wraps modulo 2^32
 *
 * Level 0 scans blocks of 256 values (`passes/scan-blocks.wgsl`) and writes each block's total; level 1
 * scans those totals the same way, and so on until one block remains, whose total is `total`. Then
 * `passes/add-offsets.wgsl` adds each level's scanned totals to the blocks of the level below. Every
 * level has its own two kernels and buffers, created once for `maxCount`, so no buffer is ever bound
 * twice in one pass.
 */
import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';

import addOffsetsShader from './passes/add-offsets.wgsl';
import scanBlocksShader from './passes/scan-blocks.wgsl';

/** Values per block: `BLELLOCH_SCAN_BLOCK` of `blelloch-scan.wgsl`. */
export const BLELLOCH_SCAN_BLOCK = 256;

/** The largest `maxCount`: 65535 blocks, the dispatch limit every WebGPU device guarantees in one dimension. */
export const BLELLOCH_SCAN_MAX_COUNT = 65535 * BLELLOCH_SCAN_BLOCK;

export interface BlellochScanOptions {
  /** The most values one `encode` scans; buffers for the block totals are sized for it. */
  readonly maxCount: number;
  /** `true` for inclusive sums (each value includes itself). Default `false` (exclusive). */
  readonly inclusive?: boolean;
  /** Label prefix of the GPU objects. Default `'blelloch-scan'`. */
  readonly label?: string;
}

export interface BlellochScan {
  /** `maxCount` given at creation. */
  readonly maxCount: number;
  /** Whether the sums are inclusive. */
  readonly inclusive: boolean;
  /** One u32: the sum of the `count` values of the last `encode`, written by its passes. Read-only for the caller. */
  readonly total: StorageBuffer;
  /** Passes per `encode` (2 levels - 1 + ...): scan passes plus add passes, the same for every count. */
  readonly passCount: number;
  /**
   * Adds the passes that write the prefix sums of `input[0 .. count)` to `output[0 .. count)` and the
   * sum to `total`. `count` defaults to `maxCount`. `input` and `output` must be different buffers of at
   * least `count * 4` bytes; values past `count` are neither read nor written. Call it at most once per
   * frame: the passes read their counts from uniforms set here.
   */
  encode(frame: Frame, input: StorageBuffer, output: StorageBuffer, count?: number): void;
  /** Releases the kernels and the buffers it owns (not `input` or `output`). Idempotent. */
  dispose(): void;
}

interface Level {
  readonly scan: Compute;
  readonly add?: Compute;
  /** The scanned values of this level for level >= 1 (level 0 writes the caller's output). */
  readonly scanned?: StorageBuffer;
  readonly totals: StorageBuffer;
}

type Destroyable = { destroy?: () => void };

function fail(message: string): never {
  throw new RangeError(`createBlellochScan: ${message}`);
}

/** The value counts of each level for `count` values: count, ceil(count / 256), ... down to 1. */
export function blellochScanLevelCounts(count: number): number[] {
  const counts = [count];
  while (counts[counts.length - 1]! > BLELLOCH_SCAN_BLOCK) counts.push(Math.ceil(counts[counts.length - 1]! / BLELLOCH_SCAN_BLOCK));
  return counts;
}

export async function createBlellochScan(gpu: Gpu, options: BlellochScanOptions): Promise<BlellochScan> {
  if (!options || typeof options !== 'object') fail(`options must be an object with maxCount, got ${String(options)}.`);
  const { maxCount } = options;
  if (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > BLELLOCH_SCAN_MAX_COUNT) {
    fail(`maxCount must be an integer from 1 to ${BLELLOCH_SCAN_MAX_COUNT}, got ${String(maxCount)}.`);
  }
  if (options.inclusive !== undefined && typeof options.inclusive !== 'boolean') fail(`inclusive must be a boolean, got ${String(options.inclusive)}.`);
  const inclusive = options.inclusive ?? false;
  const label = options.label ?? 'blelloch-scan';

  const sizes = blellochScanLevelCounts(maxCount);
  const kernels: Compute[] = [];
  const buffers: StorageBuffer[] = [];
  const own = <T>(list: T[], item: T): T => {
    list.push(item);
    return item;
  };
  const releaseAll = () => {
    for (const kernel of kernels) kernel.dispose();
    for (const buffer of buffers) (buffer as Destroyable).destroy?.();
  };

  const levels: Level[] = [];
  let total: StorageBuffer;
  try {
    total = own(buffers, storage(gpu, 4, 'read-write'));
    for (let k = 0; k < sizes.length; k++) {
      const blocks = Math.ceil(sizes[k]! / BLELLOCH_SCAN_BLOCK);
      const last = k === sizes.length - 1;
      // The top level's single block total is the grand total.
      const totals = last ? total : own(buffers, storage(gpu, blocks * 4, 'read-write'));
      const scanned = k === 0 ? undefined : own(buffers, storage(gpu, sizes[k]! * 4, 'read-write'));
      const scan = own(
        kernels,
        compute(gpu, scanBlocksShader, {
          label: `${label}-scan-${k}`,
          set: k === 0 ? { totals } : { totals, source: levels[k - 1]!.totals, scanned },
        }),
      );
      levels.push({ scan, scanned, totals });
    }
    // Add passes: level k gets the scanned totals of level k + 1.
    for (let k = 0; k < levels.length - 1; k++) {
      const add = own(
        kernels,
        compute(gpu, addOffsetsShader, {
          label: `${label}-add-${k}`,
          set: k === 0 ? { offsets: levels[1]!.scanned } : { offsets: levels[k + 1]!.scanned, scanned: levels[k]!.scanned },
        }),
      );
      levels[k] = { ...levels[k]!, add };
    }
    await Promise.all(kernels.map((kernel) => kernel.compile()));
  } catch (error) {
    try {
      releaseAll();
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }

  let disposed = false;
  let boundInput: StorageBuffer | undefined;
  let boundOutput: StorageBuffer | undefined;

  const checkBuffer = (name: string, buffer: unknown, count: number): StorageBuffer => {
    const candidate = buffer as StorageBuffer | undefined;
    if (!candidate || typeof candidate !== 'object' || typeof candidate.size !== 'number') {
      throw new TypeError(`blellochScan.encode: ${name} must be a StorageBuffer from storage(gpu, ...), got ${String(buffer)}.`);
    }
    if (candidate.size < count * 4) {
      throw new RangeError(`blellochScan.encode: ${name} holds ${candidate.size} bytes, fewer than count * 4 = ${count * 4}.`);
    }
    return candidate;
  };

  return {
    maxCount,
    inclusive,
    total: total!,
    passCount: levels.length * 2 - 1,
    encode(frame, input, output, count = maxCount) {
      if (disposed) throw new Error('blellochScan.encode: called after dispose().');
      if (!Number.isInteger(count) || count < 0 || count > maxCount) {
        throw new RangeError(`blellochScan.encode: count must be an integer from 0 to maxCount (${maxCount}), got ${String(count)}.`);
      }
      // Validate everything before changing anything.
      checkBuffer('input', input, count);
      checkBuffer('output', output, count);
      if (input === output) throw new RangeError('blellochScan.encode: input and output must be different buffers (the scan is not in place).');

      if (input !== boundInput || output !== boundOutput) {
        levels[0]!.scan.set({ source: input, scanned: output });
        levels[0]!.add?.set({ scanned: output });
        boundInput = input;
        boundOutput = output;
      }
      // Each level runs even for small counts (one block of zeros at worst), so `total` is always written.
      const counts: number[] = [count];
      for (let k = 1; k < levels.length; k++) counts.push(Math.max(1, Math.ceil(counts[k - 1]! / BLELLOCH_SCAN_BLOCK)));
      levels.forEach((level, k) => {
        const uniform = { count: counts[k]!, inclusive: k === 0 && inclusive ? 1 : 0, _pad0: 0, _pad1: 0 };
        level.scan.set({ level: uniform });
        level.add?.set({ level: uniform });
      });
      frame.computePass({ label }, (pass) => {
        levels.forEach((level, k) => pass.dispatch(level.scan, Math.max(1, Math.ceil(counts[k]! / BLELLOCH_SCAN_BLOCK))));
        for (let k = levels.length - 2; k >= 0; k--) {
          const blocks = Math.ceil(counts[k]! / BLELLOCH_SCAN_BLOCK);
          if (blocks > 0) pass.dispatch(levels[k]!.add!, blocks);
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
    },
  };
}

export { blellochScanCpu } from './reference';
