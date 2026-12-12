/**
 * The functions of `simplex-noise.wgsl` against the reference written from the patent's description
 * (`reference.ts`, one implementation for every dimension, in doubles), on the native adapter, through
 * `probe.wgsl`: 4096 points with f32 coordinates in [-64, 64]^n and random seeds, and 240 points with equal
 * coordinates on a pair of axes (exact ties of the corner order). The gradient is
 * compared with central differences of the reference. Pass: |gpu - reference| <= 5e-5 for the noise
 * and 5e-3 for the gradient (the kernel's fourth power and the amplitudes near 100 magnify f32 rounding).
 * Skipped with a message when no native adapter can be acquired. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import { MODE_GRADIENT3, MODE_NOISE2, MODE_NOISE3, MODE_NOISE4, randomPoints, runProbe, type NodeGpu, type ProbePoint } from './probe';
import { simplexGradientReference, simplexNoiseReference } from './reference';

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

/**
 * Points with exact ties between offsets: equal coordinates give equal skewed offsets, where the tie rule
 * decides the corners (grid-aligned and symmetric inputs hit them in real use).
 */
function tiePoints(): ProbePoint[] {
  const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  return randomPoints(240, 20, 0x1234567).map(({ p, seed }, i) => {
    const q = [...p] as [number, number, number, number];
    const [a, b] = pairs[i % pairs.length]!;
    q[b!] = q[a!]!;
    if (i % 12 === 11) q.fill(q[0]!);
    return { p: q, seed };
  });
}

const POINTS: ProbePoint[] = [{ p: [0, 0, 0, 0], seed: 0 }, { p: [0.25, 0.5, 0.75, 1], seed: 0 }, ...tiePoints(), ...randomPoints(4096, 64)];

function maxError(values: Float32Array, lanes: number[], expected: (point: ProbePoint) => number[]): { max: number; at: string } {
  let max = 0;
  let at = '';
  POINTS.forEach((point, i) => {
    const want = expected(point);
    lanes.forEach((lane, l) => {
      const error = Math.abs(values[i * 4 + lane]! - want[l]!);
      if (error > max) {
        max = error;
        at = `p ${point.p.join(', ')} seed ${point.seed} lane ${lane}: gpu ${values[i * 4 + lane]} reference ${want[l]}`;
      }
    });
  });
  return { max, at };
}

describe('simplex-noise on the GPU', () => {
  for (const [name, mode, n] of [['simplexNoise2', MODE_NOISE2, 2], ['simplexNoise3', MODE_NOISE3, 3], ['simplexNoise4', MODE_NOISE4, 4]] as const) {
    it(`${name} matches the reference`, async (context) => {
      if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
      const values = await runProbe(gpu, POINTS, mode);
      const { max, at } = maxError(values, [0], ({ p, seed }) => [simplexNoiseReference(p.slice(0, n), seed)]);
      console.log(`${name}: max |gpu - reference| = ${max.toExponential(2)} (${at})`);
      expect(max).toBeLessThanOrEqual(5e-5);
    });
  }

  it('simplexNoise3Gradient gives the noise in w and its gradient in xyz', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const values = await runProbe(gpu, POINTS, MODE_GRADIENT3);
    const value = maxError(values, [3], ({ p, seed }) => [simplexNoiseReference(p.slice(0, 3), seed)]);
    const gradient = maxError(values, [0, 1, 2], ({ p, seed }) => simplexGradientReference(p.slice(0, 3), seed));
    console.log(`simplexNoise3Gradient: value ${value.max.toExponential(2)}, gradient ${gradient.max.toExponential(2)} (${gradient.at})`);
    expect(value.max).toBeLessThanOrEqual(5e-5);
    expect(gradient.max).toBeLessThanOrEqual(5e-3);
  });
});
