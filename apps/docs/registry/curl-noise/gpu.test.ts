/**
 * `curlNoise3` against the reference written from the paper (`reference.ts`: central differences of the
 * Perlin reference potential, in doubles), on the native adapter, through `probe.wgsl`: 4096 inputs
 * with f32 positions in [-32, 32]^3, times in [0, 100] and random seeds. Pass: |gpu - reference| <= 2e-4
 * per component (the drifted position is rounded to f32 before the gradient is taken). Skipped with a
 * message when no native adapter can be acquired. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import { randomInputs, runProbe, type NodeGpu } from './probe';
import { curlNoise3Reference } from './reference';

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

describe('curl-noise on the GPU', () => {
  it('curlNoise3 matches the curl of the reference potential', async (context) => {
    if (!gpu) return context.skip(`no native adapter: ${unavailable}`);
    const inputs = [{ p: [0.25, 0.5, 0.75] as const, time: 0, seed: 0 }, ...randomInputs(4096, 32)];
    const values = await runProbe(gpu, inputs);
    let max = 0;
    let at = '';
    inputs.forEach(({ p, time, seed }, i) => {
      const want = curlNoise3Reference(p, time, seed);
      for (let a = 0; a < 3; a += 1) {
        const error = Math.abs(values[i * 4 + a]! - want[a]!);
        if (error > max) {
          max = error;
          at = `p ${p.join(', ')} time ${time} seed ${seed} axis ${a}: gpu ${values[i * 4 + a]} reference ${want[a]}`;
        }
      }
    });
    console.log(`curlNoise3: max |gpu - reference| = ${max.toExponential(2)} (${at})`);
    expect(max).toBeLessThanOrEqual(2e-4);
  });
});
