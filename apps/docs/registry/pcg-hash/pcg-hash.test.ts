/**
 * The CPU twins of `pcg-hash.ts` against the reference transcribed from the paper (`reference.ts`),
 * the worked values of the contract, and the input validation. The shader is compared in gpu.test.ts.
 */
import { describe, expect, it } from 'vitest';

import { pcgHash2dCpu, pcgHash3dCpu, pcgHash4dCpu, pcgHashCpu, pcgHashToUnitCpu } from './pcg-hash';
import { pcg2dReference, pcg3dReference, pcg4dReference, pcgReference, pcgToUnitReference } from './reference';

function* inputs(count: number): Generator<[number, number, number, number]> {
  let state = 0x2545f491;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  yield [0, 0, 0, 0];
  yield [0xffff_ffff, 0xffff_ffff, 0xffff_ffff, 0xffff_ffff];
  yield [0x8000_0000, 1, 0, 0xffff_ffff];
  for (let i = 0; i < count; i += 1) yield [next(), next(), next(), next()];
}

describe('pcg-hash CPU twins', () => {
  it('give the worked values of the contract', () => {
    // pcg(0): state = 2891336453, shift = (state >> 28) + 4 = 14, word = 129708028, hash = 129708028 ^ 30.
    expect(pcgHashCpu(0)).toBe(129708002);
    expect(pcgHashCpu(1)).toBe(2831084092);
    expect(pcgHash3dCpu([1, 2, 3])).toEqual([4204755366, 1223881804, 1500469937]);
    expect(pcgHashToUnitCpu(129708002)).toBe(506671 / 16_777_216);
    expect(pcgHashToUnitCpu(0xffff_ffff)).toBe(1 - 2 ** -24);
  });

  it('match the paper transcription bit for bit', () => {
    for (const v of inputs(2000)) {
      expect(pcgHashCpu(v[0])).toBe(pcgReference(v[0]));
      expect(pcgHash2dCpu([v[0], v[1]])).toEqual(pcg2dReference([v[0], v[1]]));
      expect(pcgHash3dCpu([v[0], v[1], v[2]])).toEqual(pcg3dReference([v[0], v[1], v[2]]));
      expect(pcgHash4dCpu(v)).toEqual(pcg4dReference(v));
      expect(pcgHashToUnitCpu(v[3])).toBe(pcgToUnitReference(v[3]));
    }
  });

  it('flip the measured share of output bits when one input bit flips (avalanche)', () => {
    const popcount = (x: number) => {
      let n = 0;
      for (let b = x >>> 0; b; b &= b - 1) n += 1;
      return n;
    };
    const share = { one: [0, 0], two: [0, 0], three: [0, 0], four: [0, 0] };
    const add = (key: keyof typeof share, a: readonly number[], b: readonly number[]) => {
      share[key][0] += a.reduce((sum, x, i) => sum + popcount(x ^ b[i]!), 0);
      share[key][1] += 32 * a.length;
    };
    for (const v of inputs(500)) {
      for (let bit = 0; bit < 32; bit += 1) {
        const f = (v[0] ^ (1 << bit)) >>> 0;
        add('one', [pcgHashCpu(v[0])], [pcgHashCpu(f)]);
        add('two', pcgHash2dCpu([v[0], v[1]]), pcgHash2dCpu([f, v[1]]));
        add('three', pcgHash3dCpu([v[0], v[1], v[2]]), pcgHash3dCpu([f, v[1], v[2]]));
        add('four', pcgHash4dCpu(v), pcgHash4dCpu([f, v[1], v[2], v[3]]));
      }
    }
    const [one, two, three, four] = Object.values(share).map(([flipped, bits]) => flipped! / bits!);
    // Measured: 0.500, 0.502, 0.442, 0.441. The 3D and 4D hashes trade some avalanche for speed.
    expect(one).toBeGreaterThan(0.49);
    expect(one).toBeLessThan(0.51);
    expect(two).toBeGreaterThan(0.49);
    expect(two).toBeLessThan(0.51);
    expect(three).toBeGreaterThan(0.42);
    expect(four).toBeGreaterThan(0.42);
  });

  it('throw a RangeError that names the argument on an input that is not a u32', () => {
    expect(() => pcgHashCpu(-1)).toThrow(/pcg-hash: v must be an integer from 0 to 4294967295, got -1/);
    expect(() => pcgHashCpu(2 ** 32)).toThrow(RangeError);
    expect(() => pcgHashCpu(1.5)).toThrow(RangeError);
    expect(() => pcgHashCpu(Number.NaN)).toThrow(RangeError);
    expect(() => pcgHash3dCpu([1, 2, -3])).toThrow(/input\[2\]/);
    expect(() => pcgHash4dCpu([1, 2, 3] as unknown as [number, number, number, number])).toThrow(/list of 4 integers/);
    expect(() => pcgHashToUnitCpu(0.5)).toThrow(/hash must be/);
  });
});
