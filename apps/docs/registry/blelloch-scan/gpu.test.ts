/**
 * `createBlellochScan` on the native adapter against the CPU reference (`reference.ts`, written from the
 * paper), for counts that hit every boundary of the levels (1, 255, 256, 257, 65 536 = 256^2, 65 537),
 * random counts, large values that wrap modulo 2^32, inclusive sums, and the total. The comparison is
 * exact (integers). Also the factory's contract: one compute pass per encode, nothing past `count`
 * written, validation that changes nothing, dispose. Skipped with a message when no native adapter can
 * be acquired, failed instead in the GPU job of CI.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init, storage, type StorageBuffer } from 'vgpu/node';

import { blellochScanCpu, blellochScanLevelCounts, createBlellochScan, BLELLOCH_SCAN_MAX_COUNT } from './blelloch-scan';

type NodeGpu = Awaited<ReturnType<typeof init>>;

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout?: number): void {
  it(
    name,
    async (context) => {
      if (!gpu && process.env.VGPU_DOCKER_TEST) {
        // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
        throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
      }
      if (!gpu) {
        context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of blelloch-scan were skipped, not run`);
        return;
      }
      await body(gpu);
    },
    timeout,
  );
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

function values(count: number, seed: number, max: number): Uint32Array<ArrayBuffer> {
  const next = random(seed);
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i++) out[i] = max >= 2 ** 32 - 1 ? next() : next() % (max + 1);
  return out;
}

async function scanOnGpu(g: NodeGpu, data: Uint32Array, maxCount: number, inclusive = false, sentinel = 0xdeadbeef) {
  const scan = await createBlellochScan(g, { maxCount, inclusive });
  const bytes = Math.max(4, maxCount * 4);
  const input = storage(g, bytes, 'read-write');
  const output = storage(g, bytes, 'read-write');
  try {
    const padded = new Uint32Array(maxCount);
    padded.set(data);
    input.write(padded);
    output.write(new Uint32Array(maxCount).fill(sentinel));
    frame(g, (f) => scan.encode(f, input, output, data.length));
    await g.settled();
    const result = new Uint32Array(await output.read());
    const total = new Uint32Array(await scan.total.read())[0]!;
    return { result, total, passCount: scan.passCount };
  } finally {
    scan.dispose();
    (input as StorageBuffer & { destroy?: () => void }).destroy?.();
    (output as StorageBuffer & { destroy?: () => void }).destroy?.();
  }
}

function firstDifference(a: Uint32Array, b: Uint32Array, count: number): string {
  for (let i = 0; i < count; i++) if (a[i] !== b[i]) return `index ${i}: gpu ${a[i]} against cpu ${b[i]}`;
  return 'none';
}

describe('blelloch-scan on the GPU', () => {
  gpuTest('worked values: [3, 1, 7, 0, 4, 1, 6, 3] gives [0, 3, 4, 11, 11, 15, 16, 22], total 25 (the paper\'s example)', async (g) => {
    const data = new Uint32Array([3, 1, 7, 0, 4, 1, 6, 3]);
    const { result, total } = await scanOnGpu(g, data, 8);
    expect(Array.from(result.subarray(0, 8))).toEqual([0, 3, 4, 11, 11, 15, 16, 22]);
    expect(total).toBe(25);
    const inclusive = await scanOnGpu(g, data, 8, true);
    expect(Array.from(inclusive.result.subarray(0, 8))).toEqual([3, 4, 11, 11, 15, 16, 22, 25]);
  });

  for (const count of [1, 2, 255, 256, 257, 1024, 1500, 65_536, 65_537, 300_001]) {
    gpuTest(`count ${count}: exact against the CPU, total, nothing written past count`, async (g) => {
      const data = values(count, count, 1000);
      const maxCount = count + 37;
      const { result, total } = await scanOnGpu(g, data, maxCount);
      const expected = blellochScanCpu(data);
      expect(firstDifference(result, expected, count)).toBe('none');
      expect(total).toBe(expected.length ? (expected[count - 1]! + data[count - 1]!) >>> 0 : 0);
      for (let i = count; i < maxCount; i++) expect(result[i], `index ${i} past count`).toBe(0xdeadbeef);
    }, 60_000);
  }

  gpuTest('values near 2^32 wrap modulo 2^32, exclusive and inclusive', async (g) => {
    const data = values(5000, 7, 2 ** 32 - 1);
    for (const inclusive of [false, true]) {
      const { result, total } = await scanOnGpu(g, data, 5000, inclusive);
      const expected = blellochScanCpu(data, { inclusive });
      expect(firstDifference(result, expected, 5000)).toBe('none');
      expect(total).toBe(blellochScanCpu(data, { inclusive: true })[4999]);
    }
  });

  gpuTest('count 0 writes nothing and a total of 0; a count below maxCount reuses the same passes', async (g) => {
    const empty = await scanOnGpu(g, new Uint32Array(0), 600);
    expect(empty.total).toBe(0);
    expect(empty.result[0]).toBe(0xdeadbeef);
    const small = await scanOnGpu(g, new Uint32Array([5, 5, 5]), 600_000);
    expect(Array.from(small.result.subarray(0, 4))).toEqual([0, 5, 10, 0xdeadbeef]);
    expect(small.total).toBe(15);
    expect(small.passCount).toBe(blellochScanLevelCounts(600_000).length * 2 - 1);
  });

  gpuTest('one instance, new buffers each call: (a, b), then (c, d), then (a, d) are each scanned from their own input', async (g) => {
    const count = 700; // three blocks, so the add pass reads the rebound output too
    const scan = await createBlellochScan(g, { maxCount: count });
    const make = () => storage(g, count * 4, 'read-write');
    const [a, b, c, d] = [make(), make(), make(), make()];
    const dataA = values(count, 11, 50);
    const dataC = values(count, 12, 50);
    a.write(dataA);
    c.write(dataC);
    try {
      for (const [input, output, data] of [
        [a, b, dataA],
        [c, d, dataC],
        [a, d, dataA],
      ] as const) {
        frame(g, (f) => scan.encode(f, input, output, count));
        await g.settled();
        const result = new Uint32Array(await output.read());
        expect(firstDifference(result, blellochScanCpu(data), count)).toBe('none');
        expect(new Uint32Array(await scan.total.read())[0]).toBe(blellochScanCpu(data, { inclusive: true })[count - 1]);
      }
      // b still holds the first scan: the later calls did not write to it.
      expect(firstDifference(new Uint32Array(await b.read()), blellochScanCpu(dataA), count)).toBe('none');
    } finally {
      scan.dispose();
      for (const buffer of [a, b, c, d] as (StorageBuffer & { destroy?: () => void })[]) buffer.destroy?.();
    }
  });

  gpuTest('validation names the problem and changes nothing; encode after dispose throws', async (g) => {
    const scan = await createBlellochScan(g, { maxCount: 100 });
    const a = storage(g, 400, 'read-write');
    const b = storage(g, 400, 'read-write');
    const small = storage(g, 40, 'read-write');
    frame(g, (f) => {
      expect(() => scan.encode(f, a, a, 10)).toThrow('blellochScan.encode: input and output must be different buffers');
      expect(() => scan.encode(f, a, b, 101)).toThrow('blellochScan.encode: count must be an integer from 0 to maxCount (100), got 101.');
      expect(() => scan.encode(f, a, small, 50)).toThrow('blellochScan.encode: output holds 40 bytes, fewer than count * 4 = 200.');
    });
    await g.settled();
    scan.dispose();
    scan.dispose();
    frame(g, (f) => expect(() => scan.encode(f, a, b, 10)).toThrow('blellochScan.encode: called after dispose().'));
    await expect(createBlellochScan(g, { maxCount: 0 })).rejects.toThrow('createBlellochScan: maxCount must be an integer from 1 to');
    await expect(createBlellochScan(g, { maxCount: BLELLOCH_SCAN_MAX_COUNT + 1 })).rejects.toThrow('maxCount');
  });
});
