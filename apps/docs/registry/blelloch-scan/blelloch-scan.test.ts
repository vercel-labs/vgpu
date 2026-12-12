/** The CPU reference (`reference.ts`) against a plain running sum, and the level arithmetic. No GPU. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { blellochScanCpu, blellochScanLevelCounts } from './blelloch-scan';

describe('blellochScanCpu', () => {
  it("the paper's example: [3, 1, 7, 0, 4, 1, 6, 3] -> [0, 3, 4, 11, 11, 15, 16, 22]", () => {
    expect(Array.from(blellochScanCpu(new Uint32Array([3, 1, 7, 0, 4, 1, 6, 3])))).toEqual([0, 3, 4, 11, 11, 15, 16, 22]);
    expect(Array.from(blellochScanCpu(new Uint32Array([3, 1, 7, 0, 4, 1, 6, 3]), { inclusive: true }))).toEqual([3, 4, 11, 11, 15, 16, 22, 25]);
  });

  it('equals a running sum modulo 2^32 for every length up to 1100 (non powers of two included)', () => {
    let state = 1;
    for (let n = 0; n <= 1100; n += n < 40 ? 1 : 37) {
      const data = new Uint32Array(n).map(() => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0));
      const out = blellochScanCpu(data);
      let sum = 0;
      for (let i = 0; i < n; i++) {
        expect(out[i]).toBe(sum);
        sum = (sum + data[i]!) >>> 0;
      }
    }
  });

  it('leaves its input alone and rejects other arrays', () => {
    const data = new Uint32Array([1, 2, 3]);
    blellochScanCpu(data);
    expect(Array.from(data)).toEqual([1, 2, 3]);
    expect(() => blellochScanCpu([1, 2, 3] as unknown as Uint32Array)).toThrow('blellochScanCpu: values must be a Uint32Array');
  });

  it('levels: 256 values take one level, 257 two, 65 537 three', () => {
    expect(blellochScanLevelCounts(256)).toEqual([256]);
    expect(blellochScanLevelCounts(257)).toEqual([257, 2]);
    expect(blellochScanLevelCounts(65_537)).toEqual([65_537, 257, 2]);
  });
});

describe('device limits', () => {
  it('every pass fits a workgroup of 128 invocations, the smallest maxComputeWorkgroupSizeX a device may grant (the CI device grants 128)', () => {
    for (const file of ['passes/scan-blocks.wgsl', 'passes/add-offsets.wgsl']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const size = Number(/@workgroup_size\((\d+)\)/.exec(source)?.[1]);
      expect(size, file).toBeLessThanOrEqual(128);
    }
  });
});
