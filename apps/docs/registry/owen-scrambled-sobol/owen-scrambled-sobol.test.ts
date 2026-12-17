import { describe, expect, it } from 'vitest';

import {
  SOBOL_OWEN_DIRECTIONS,
  sobolOwen2dCpu,
  sobolOwen4dCpu,
  sobolOwenBitsCpu,
  sobolOwenCpu,
  sobolOwenGroupCpu,
  sobolOwenScrambleCpu,
  sobolOwenSobolCpu,
} from './owen-scrambled-sobol';
import { directionsReference, bitsReference, scrambleReference, sobolReference } from './reference';

describe('owen-scrambled-sobol CPU twins', () => {
  it('keeps exactly the common prefix length, including the low bit', () => {
    for (let b = 0; b < 32; b++) {
      const x = 0xb63f727a;
      const y = (x ^ (1 << b)) >>> 0;
      expect(Math.clz32(sobolOwenScrambleCpu(x, 19) ^ sobolOwenScrambleCpu(y, 19))).toBe(31 - b);
    }
  });

  it('matches the Joe-Kuo vectors', () => {
    // Joe and Kuo's first ten 3D points (Gray code order).
    const gray = (i: number) => (i ^ (i >>> 1)) >>> 0;
    expect(Array.from({ length: 10 }, (_, i) => [0, 1, 2].map((d) => sobolOwenSobolCpu(gray(i), d) / 2 ** 32).join(' ')).slice(8)).toEqual([
      '0.1875 0.3125 0.9375',
      '0.6875 0.8125 0.4375',
    ]);
    expect(SOBOL_OWEN_DIRECTIONS.map((row, d) => row.every((v, j) => BigInt(v) === directionsReference(d + 1)[j]))).toEqual([true, true, true]);
  });

  it('match the reference bit for bit', () => {
    for (let i = 0; i < 3000; i += 1) {
      const index = Math.imul(i, 2654435761) >>> 0;
      const seed = (i * 7919) >>> 0;
      expect(sobolOwenScrambleCpu(index, seed)).toBe(scrambleReference(index, seed));
      expect(sobolOwenBitsCpu(index, i % 132, seed)).toBe(bitsReference(index, i % 132, seed));
      expect(sobolOwenSobolCpu(index, i % 4)).toBe(sobolReference(index, i % 4));
    }
    expect(sobolOwen4dCpu(5, 9)[2]).toBe(sobolOwenCpu(5, 2, 9));
    expect(sobolOwen2dCpu(5, 9)).toEqual([sobolOwenCpu(5, 0, 9), sobolOwenCpu(5, 1, 9)]);
  });

  it('fills every dyadic box of area 1/N in each camera or bounce pair', () => {
    for (const seed of [0, 1, 0xdeadbeef]) for (const d of [0, 4, 8, 128]) {
      for (let m = 1; m <= 10; m++) {
        const n = 2 ** m;
        const points = Array.from({ length: n }, (_, i) =>
          [sobolOwenBitsCpu(i, d, seed), sobolOwenBitsCpu(i, d + 1, seed)] as const);
        for (let a = 0; a <= m; a++) {
          const cells = points.map(([x, y]) => Math.floor(x / 2 ** (32 - a)) * 2 ** (m - a) + Math.floor(y / 2 ** (32 - m + a)));
          expect(new Set(cells).size).toBe(n);
        }
      }
    }
  });

  it('give different points for different seeds and beyond dimension 3', () => {
    expect(sobolOwenBitsCpu(3, 0, 1)).not.toBe(sobolOwenBitsCpu(3, 0, 2));
    expect(sobolOwenBitsCpu(3, 4, 1)).not.toBe(sobolOwenBitsCpu(3, 0, 1));
  });

  it('uses the same dimensions for group and scalar calls at both ends of the range', () => {
    for (const group of [0, 1, 32, 0x3fffffff]) {
      expect(sobolOwenGroupCpu(0xffffffff, group, 7)).toEqual(
        [0, 1, 2, 3].map(d => sobolOwenCpu(0xffffffff, group * 4 + d, 7)),
      );
    }
    expect(() => sobolOwenGroupCpu(1, 2 ** 30)).toThrow(/group/);
  });

  it('throw a RangeError naming the field on wrong input', () => {
    expect(() => sobolOwenCpu(-1, 0)).toThrow(/owen-scrambled-sobol: index must be an integer from 0 to 4294967295, got -1/);
    expect(() => sobolOwenCpu(0, 1.5)).toThrow(/dimension must be/);
    expect(() => sobolOwenCpu(0, 0, 2 ** 32)).toThrow(/seed must be/);
  });
});
