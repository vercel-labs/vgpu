/**
 * The functions of `improved-perlin-noise.wgsl` against the reference written from the paper
 * (`reference.ts`, doubles), on the native adapter, through `probe.wgsl`: 4096 points with f32
 * coordinates in [-64, 64] and random seeds, plus points on lattice faces and corners. The gradient is
 * compared with central differences of the reference. Pass: |gpu - reference| <= 2e-5 for the noise,
 * 2e-3 for the gradient, 1e-4 for the fractal sum (its octaves multiply the coordinates in f32).
 * Skipped with a message when no native adapter can be acquired. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import { MODE_FBM, MODE_GRADIENT, MODE_NOISE2, MODE_NOISE3, randomPoints, runProbe, type NodeGpu, type ProbePoint } from './probe';
import { perlinFbm3Reference, perlinNoise2Reference, perlinNoise3GradientReference, perlinNoise3Reference } from './reference';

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

const edges: ProbePoint[] = [
  { p: [0, 0, 0], seed: 0 },
  { p: [1, -2, 3], seed: 0 },
  { p: [0.5, 0.5, 0.5], seed: 0 },
  { p: [-0.5, 2, 7.25], seed: 3 },
  { p: [Math.fround(1 - 2 ** -20), 0.25, 0.75], seed: 0 },
  { p: [1, 0.25, 0.75], seed: 0 },
];
const POINTS = [...edges, ...randomPoints(4096, 64)];

function maxError(gpuValues: Float32Array, lanes: number[], expected: (point: ProbePoint) => number[]): { max: number; at: string } {
  let max = 0;
  let at = '';
  POINTS.forEach((point, i) => {
    const want = expected(point);
    lanes.forEach((lane, l) => {
      const error = Math.abs(gpuValues[i * 4 + lane]! - want[l]!);
      if (error > max) {
        max = error;
        at = `p ${point.p.join(', ')} seed ${point.seed} lane ${lane}: gpu ${gpuValues[i * 4 + lane]} reference ${want[l]}`;
      }
    });
  });
  return { max, at };
}

describe('improved-perlin-noise on the GPU', () => {
  it('perlinNoise3 matches the reference', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const values = await runProbe(gpu, POINTS, MODE_NOISE3);
    const { max, at } = maxError(values, [0], ({ p, seed }) => [perlinNoise3Reference(p[0], p[1], p[2], seed)]);
    console.log(`perlinNoise3: max |gpu - reference| = ${max.toExponential(2)} (${at})`);
    expect(max).toBeLessThanOrEqual(2e-5);
    expect(values[0]).toBe(0);
  });

  it('perlinNoise2 matches the reference on the plane z = 0', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const values = await runProbe(gpu, POINTS, MODE_NOISE2);
    const { max, at } = maxError(values, [0], ({ p, seed }) => [perlinNoise2Reference(p[0], p[1], seed)]);
    console.log(`perlinNoise2: max |gpu - reference| = ${max.toExponential(2)} (${at})`);
    expect(max).toBeLessThanOrEqual(2e-5);
  });

  it('perlinNoise3Gradient gives the noise in w and its gradient in xyz', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const values = await runProbe(gpu, POINTS, MODE_GRADIENT);
    const value = maxError(values, [3], ({ p, seed }) => [perlinNoise3Reference(p[0], p[1], p[2], seed)]);
    const gradient = maxError(values, [0, 1, 2], ({ p, seed }) => perlinNoise3GradientReference(p[0], p[1], p[2], seed));
    console.log(`perlinNoise3Gradient: value ${value.max.toExponential(2)}, gradient ${gradient.max.toExponential(2)} (${gradient.at})`);
    expect(value.max).toBeLessThanOrEqual(2e-5);
    expect(gradient.max).toBeLessThanOrEqual(2e-3);
  });

  it('perlinFbm3 matches the reference for two parameter sets', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    for (const fbm of [{ octaves: 5, lacunarity: 2, gain: 0.5 }, { octaves: 3, lacunarity: 2.7, gain: 0.35 }]) {
      const values = await runProbe(gpu, POINTS, MODE_FBM, fbm);
      const { max, at } = maxError(values, [0], ({ p, seed }) => [perlinFbm3Reference(p[0], p[1], p[2], fbm.octaves, fbm.lacunarity, fbm.gain, seed)]);
      console.log(`perlinFbm3 ${JSON.stringify(fbm)}: max |gpu - reference| = ${max.toExponential(2)} (${at})`);
      expect(max).toBeLessThanOrEqual(1e-4);
    }
    const none = await runProbe(gpu, POINTS.slice(0, 4), MODE_FBM, { octaves: 0, lacunarity: 2, gain: 0.5 });
    expect([...none].filter((_, i) => i % 4 === 0)).toEqual([0, 0, 0, 0]);
  });
});
