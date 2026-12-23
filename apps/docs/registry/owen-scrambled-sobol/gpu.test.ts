import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import { pcgToUnitReference } from '../pcg-hash/reference';
import { MODE_4D, MODE_BITS, MODE_FLOATS, MODE_PLAIN, MODE_SCRAMBLE, MODE_SOBOL, runProbe, type NodeGpu } from './probe';
import { sobolOwenPlainBitsCpu } from './owen-scrambled-sobol';
import { scrambleReference, bitsReference, sobolReference } from './reference';

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => gpu?.dispose());

function cases(count: number): number[][] {
  let state = 0x3c6ef372;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  const list: number[][] = [];
  for (let i = 0; i < count; i += 1) list.push([i < 256 ? i : next(), i < 256 ? i % 132 : next(), i % 3 === 0 ? 12345 : next(), next()]);
  return list;
}

const CASES = cases(4096);

describe('owen-scrambled-sobol on the GPU', () => {
  it('sobolOwenScramble matches the binary tree', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const result = await runProbe(gpu, CASES, MODE_SCRAMBLE);
    expect(CASES.filter((c, i) => result[i * 4] !== scrambleReference(c[3]!, c[2]!))).toEqual([]);
  });

  it('sobolOwenSobol gives the published first ten points and matches the construction', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const gray = (i: number) => (i ^ (i >>> 1)) >>> 0;
    const inputs = Array.from({ length: 10 }, (_, i) => [0, 1, 2].map((d) => [gray(i), d, 0, 0])).flat();
    const result = await runProbe(gpu, inputs, MODE_SOBOL);
    const points = Array.from({ length: 10 }, (_, i) => [0, 1, 2].map((d) => result[(i * 3 + d) * 4]! / 2 ** 32));
    expect(points.map((p) => p.join(' '))).toEqual([
      '0 0 0', '0.5 0.5 0.5', '0.75 0.25 0.25', '0.25 0.75 0.75', '0.375 0.375 0.625',
      '0.875 0.875 0.125', '0.625 0.125 0.875', '0.125 0.625 0.375', '0.1875 0.3125 0.9375', '0.6875 0.8125 0.4375',
    ]);
    const all = await runProbe(gpu, CASES, MODE_SOBOL);
    expect(CASES.filter((c, i) => all[i * 4] !== sobolReference(c[0]!, Math.min(c[1]!, 3)))).toHaveLength(0);
  });

  it('sobolOwenBits matches the fixed basis and prefix tree bit for bit across the u32 dimension range', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const result = await runProbe(gpu, CASES, MODE_BITS);
    const wrong = CASES.filter((c, i) => result[i * 4] !== bitsReference(c[0]!, c[1]!, c[2]!));
    console.log(`sobolOwenBits: ${wrong.length} of ${CASES.length} differ from the reference`);
    expect(wrong).toEqual([]);
  });

  it('sobolOwenPlainBits is the value sobolOwenBits scrambles, on both sides', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const result = await runProbe(gpu, CASES, MODE_PLAIN);
    expect(CASES.filter((c, i) => result[i * 4] !== sobolOwenPlainBitsCpu(c[0]!, c[1]!))).toEqual([]);
    expect(CASES.filter((c, i) => result[i * 4 + 1] !== bitsReference(c[0]!, c[1]!, c[2]!))).toEqual([]);
  });

  it('sobolOwen, sobolOwen2d and sobolOwen4d give the floats of those bits', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const four = new Float32Array((await runProbe(gpu, CASES, MODE_4D)).buffer);
    const floats = await runProbe(gpu, CASES, MODE_FLOATS);
    const asFloat = new Float32Array(floats.buffer);
    let wrong = 0;
    CASES.forEach(([index, dimension, seed], i) => {
      const bits = [0, 1, 2, 3].map(d => bitsReference(index!, d, seed!)).map(pcgToUnitReference);
      for (let d = 0; d < 4; d += 1) if (four[i * 4 + d] !== bits[d]) wrong += 1;
      if (asFloat[i * 4] !== pcgToUnitReference(bitsReference(index!, dimension!, seed!))) wrong += 1;
      if (asFloat[i * 4 + 3] !== asFloat[i * 4]) wrong += 1;
      if (asFloat[i * 4 + 1] !== bits[0] || asFloat[i * 4 + 2] !== bits[1]) wrong += 1;
    });
    expect(wrong).toBe(0);
  });
});
