/**
 * Every function of `pcg-hash.wgsl` against the reference transcribed from the paper (`reference.ts`),
 * on the native adapter, through `probe.wgsl`: the worked values of the contract, the inputs at the
 * edges of u32 (0, 1, 2^31, 2^32 - 1 in every lane), and 4096 pseudo-random inputs from a fixed seed.
 * Integer hashes must match bit for bit; `pcgHashToUnit` too (its results are exact in f32).
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import { MODE_HASH, MODE_HASH_2D, MODE_HASH_3D, MODE_HASH_4D, MODE_TO_UNIT, runProbe, type NodeGpu } from './probe';
import { pcg2dReference, pcg3dReference, pcg4dReference, pcgReference, pcgToUnitReference } from './reference';

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => gpu?.dispose());

/** xorshift32 from a fixed seed: the test's inputs, not the item. */
function inputs(count: number): number[][] {
  let state = 0x9e3779b9;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  const edges = [0, 1, 0x8000_0000, 0xffff_ffff];
  const cases = edges.flatMap((a) => edges.map((b) => [a, b, edges[(edges.indexOf(a) + 1) % 4]!, b]));
  cases.push([0, 0, 0, 0], [1, 2, 3, 4]);
  while (cases.length < count) cases.push([next(), next(), next(), next()]);
  return cases;
}

const CASES = inputs(4096);

const MODES = [
  { name: 'pcgHash', mode: MODE_HASH, lanes: 1, reference: (v: number[]) => [pcgReference(v[0]!)] },
  { name: 'pcgHash2d', mode: MODE_HASH_2D, lanes: 2, reference: (v: number[]) => pcg2dReference([v[0]!, v[1]!]) },
  { name: 'pcgHash3d', mode: MODE_HASH_3D, lanes: 3, reference: (v: number[]) => pcg3dReference([v[0]!, v[1]!, v[2]!]) },
  { name: 'pcgHash4d', mode: MODE_HASH_4D, lanes: 4, reference: (v: number[]) => pcg4dReference([v[0]!, v[1]!, v[2]!, v[3]!]) },
] as const;

describe('pcg-hash on the GPU', () => {
  for (const { name, mode, lanes, reference } of MODES) {
    it(`${name} matches the paper's listing bit for bit on ${CASES.length} inputs`, async (context) => {
      if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
      const result = await runProbe(gpu, CASES, mode);
      let mismatches = 0;
      let first = '';
      CASES.forEach((input, i) => {
        const expected = reference(input);
        for (let lane = 0; lane < lanes; lane += 1) {
          if (result[i * 4 + lane] !== expected[lane]) {
            mismatches += 1;
            first ||= `input ${input.join(',')} lane ${lane}: gpu ${result[i * 4 + lane]} expected ${expected[lane]}`;
          }
        }
      });
      console.log(`${name}: ${mismatches} of ${CASES.length * lanes} lanes differ from the reference`);
      expect(first).toBe('');
    });
  }

  it('pcgHash on the worked values of the contract', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const result = await runProbe(gpu, [[0], [1]], MODE_HASH);
    expect([result[0], result[4]]).toEqual([129708002, 2831084092]);
    const three = await runProbe(gpu, [[1, 2, 3]], MODE_HASH_3D);
    expect([...three.subarray(0, 3)]).toEqual([4204755366, 1223881804, 1500469937]);
  });

  it('pcgHashToUnit gives the exact float of the top 24 bits, in [0, 1)', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const hashes = CASES.map((input) => [input[0]!]);
    const bits = await runProbe(gpu, hashes, MODE_TO_UNIT);
    const floats = new Float32Array(bits.buffer);
    let mismatches = 0;
    hashes.forEach(([hash], i) => {
      if (floats[i * 4] !== pcgToUnitReference(hash!)) mismatches += 1;
    });
    expect(mismatches).toBe(0);
    const max = await runProbe(gpu, [[0xffff_ffff]], MODE_TO_UNIT);
    expect(new Float32Array(max.buffer)[0]).toBe(1 - 2 ** -24);
  });
});
