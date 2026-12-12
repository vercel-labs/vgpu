/**
 * The CPU twins of `owen-scrambled-sobol.ts` against the reference (`reference.ts`) and the published
 * vectors, the property Owen scrambling keeps (every 2^m points of dimensions 0 and 1 form a (0, m, 2)-net:
 * one point in each elementary interval of area 2^-m), and the input validation.
 */
import { describe, expect, it } from 'vitest';

import { pcgReference } from '../pcg-hash/reference';
import {
  SOBOL_OWEN_DIRECTIONS,
  sobolOwen2dCpu,
  sobolOwen4dCpu,
  sobolOwenBitsCpu,
  sobolOwenCpu,
  sobolOwenLaineKarrasCpu,
  sobolOwenScrambleCpu,
  sobolOwenSobolCpu,
} from './owen-scrambled-sobol';
import { directionsReference, laineKarrasReference, nestedUniformScrambleReference, shuffledScrambledSobol4dReference, sobolReference } from './reference';

const combine = (seed: number, value: number) => pcgReference((seed ^ pcgReference(value >>> 0)) >>> 0);

describe('owen-scrambled-sobol CPU twins', () => {
  it('give the published vectors', () => {
    // Table 1 of the paper: the first 16 radical-inverse values through laine_karras_permutation(x, 0x552553bc).
    const inputs = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15].map((k) => (k << 28) >>> 0);
    const expected = [0x71b1c2ac, 0xf1b1c2ac, 0xb1b1c2ac, 0x31b1c2ac, 0xd1b1c2ac, 0x51b1c2ac, 0x11b1c2ac, 0x91b1c2ac,
      0xc1b1c2ac, 0x41b1c2ac, 0x01b1c2ac, 0x81b1c2ac, 0xa1b1c2ac, 0x21b1c2ac, 0xe1b1c2ac, 0x61b1c2ac];
    expect(inputs.map((x) => sobolOwenLaineKarrasCpu(x, 0x552553bc))).toEqual(expected);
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
      expect(sobolOwenLaineKarrasCpu(index, seed)).toBe(laineKarrasReference(index, seed));
      expect(sobolOwenScrambleCpu(index, seed)).toBe(nestedUniformScrambleReference(index, seed));
      expect(sobolOwenSobolCpu(index, i % 4)).toBe(sobolReference(index, i % 4));
      expect([0, 1, 2, 3].map((d) => sobolOwenBitsCpu(i, d, seed))).toEqual(shuffledScrambledSobol4dReference(i, seed, combine));
    }
    expect(sobolOwen4dCpu(5, 9)[2]).toBe(sobolOwenCpu(5, 2, 9));
    expect(sobolOwen2dCpu(5, 9)).toEqual([sobolOwenCpu(5, 0, 9), sobolOwenCpu(5, 1, 9)]);
  });

  it('keep the (0, m, 2)-net of dimensions 0 and 1 for every seed', () => {
    const m = 8;
    const n = 2 ** m;
    for (const seed of [0, 1, 12345, 0xdeadbeef]) {
      const points = Array.from({ length: n }, (_, i) => [sobolOwenBitsCpu(i, 0, seed), sobolOwenBitsCpu(i, 1, seed)]);
      for (let a = 0; a <= m; a += 1) {
        const cells = new Set(points.map(([x, y]) => `${x! >>> (32 - a) >>> 0}:${a === m ? 0 : y! >>> (32 - (m - a)) >>> 0}`));
        expect(cells.size, `seed ${seed}, intervals 2^-${a} x 2^-${m - a}`).toBe(n);
      }
    }
  });

  it('give different points for different seeds and beyond dimension 3', () => {
    expect(sobolOwenBitsCpu(3, 0, 1)).not.toBe(sobolOwenBitsCpu(3, 0, 2));
    expect(sobolOwenBitsCpu(3, 4, 1)).not.toBe(sobolOwenBitsCpu(3, 0, 1));
  });

  it('throw a RangeError naming the field on wrong input', () => {
    expect(() => sobolOwenCpu(-1, 0)).toThrow(/owen-scrambled-sobol: index must be an integer from 0 to 4294967295, got -1/);
    expect(() => sobolOwenCpu(0, 1.5)).toThrow(/dimension must be/);
    expect(() => sobolOwenCpu(0, 0, 2 ** 32)).toThrow(/seed must be/);
  });
});
