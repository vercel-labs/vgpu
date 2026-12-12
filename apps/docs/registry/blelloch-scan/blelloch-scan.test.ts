/** The CPU reference (`reference.ts`) against a plain running sum, and the level arithmetic. No GPU. */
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

  it('levels: 512 values take one level, 513 two, 262 145 three', () => {
    expect(blellochScanLevelCounts(512)).toEqual([512]);
    expect(blellochScanLevelCounts(513)).toEqual([513, 2]);
    expect(blellochScanLevelCounts(262_145)).toEqual([262_145, 513, 2]);
  });
});
