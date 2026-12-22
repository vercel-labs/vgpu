/**
 * `multiscatter-energy-compensation.wgsl` against the CPU twins on the native adapter, through
 * `sample-probe.wgsl`: 128 pseudo-random cases (fixed seed) and the edges per function (E_avg 1, f0 0
 * and 1); pass when |gpu - cpu| <= 1e-6 + 2e-5 |cpu| (2e-5 + 1e-4 |cpu| for multiscatterAverageAlbedo,
 * 8 x 32 samples through splitSumDfg). The CPU gets the f32-rounded inputs the shader gets. Skipped with
 * a message when no native adapter can be acquired, failed instead in the GPU job of CI. Each run prints
 * the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  multiscatterAverageAlbedoAtCpu,
  multiscatterAverageAlbedoCpu,
  multiscatterCompensationCpu,
  multiscatterFresnelAverageCpu,
  multiscatterFresnelCpu,
  multiscatterLobeCpu,
  multiscatterSingleAlbedoCpu,
} from './multiscatter-energy-compensation';
import {
  DEFAULT_CASE,
  MODE_AVERAGE_ALBEDO,
  MODE_AVERAGE_ALBEDO_AT,
  PROBE_TABLE,
  MODE_COMPENSATION,
  MODE_FRESNEL,
  MODE_FRESNEL_AVERAGE,
  MODE_LOBE,
  MODE_SINGLE_ALBEDO,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  it(name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of multiscatter-energy-compensation were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function cases(seed: number): ProbeCase[] {
  const next = random(seed);
  const list = Array.from({ length: 128 }, (): ProbeCase => {
    const a = next();
    return { ...DEFAULT_CASE, f0: [next(), next(), next()], eOut: next(), dfg: [a, next() * (1 - a)], eIn: next(), eAvg: 0.3 + 0.69 * next(), roughness: next() };
  });
  return [
    ...list,
    { ...DEFAULT_CASE, eAvg: 1 },
    { ...DEFAULT_CASE, f0: [0, 0, 0] },
    { ...DEFAULT_CASE, f0: [1, 1, 1], dfg: [1 - Math.LN2, 0], eAvg: 0.4091 },
    { ...DEFAULT_CASE, roughness: 1 },
  ];
}

const one = (x: number): [number, number, number] => [x, 0, 0];

const FUNCTIONS = [
  { name: 'multiscatterSingleAlbedo', mode: MODE_SINGLE_ALBEDO, channels: 1, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => one(multiscatterSingleAlbedoCpu(c.dfg)) },
  { name: 'multiscatterFresnelAverage', mode: MODE_FRESNEL_AVERAGE, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => multiscatterFresnelAverageCpu(c.f0) },
  { name: 'multiscatterLobe', mode: MODE_LOBE, channels: 1, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => one(multiscatterLobeCpu(c.eOut, c.eIn, c.eAvg)) },
  { name: 'multiscatterFresnel', mode: MODE_FRESNEL, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => multiscatterFresnelCpu(c.f0, c.eAvg) },
  { name: 'multiscatterCompensation', mode: MODE_COMPENSATION, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => multiscatterCompensationCpu(c.dfg, c.eAvg, c.f0) },
  { name: 'multiscatterAverageAlbedo', mode: MODE_AVERAGE_ALBEDO, channels: 1, absolute: 2e-5, relative: 1e-4, cpu: (c: ProbeCase) => one(multiscatterAverageAlbedoCpu(c.roughness, c.steps, c.sampleCount)) },
  { name: 'multiscatterAverageAlbedoAt', mode: MODE_AVERAGE_ALBEDO_AT, channels: 1, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => one(multiscatterAverageAlbedoAtCpu(PROBE_TABLE, c.roughness)) },
] as const;

describe('multiscatter-energy-compensation on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the edges match the CPU twin`, async (g) => {
      const list = cases(0x3c1 + fn.mode);
      const results = await runProbe(g, list, fn.mode);
      let worst = 0;
      let use = 0;
      let largest = 0;
      list.forEach((original, i) => {
        const want = fn.cpu(roundedCase(original));
        for (let k = 0; k < fn.channels; k++) {
          const got = results[i]![k]!;
          expect(Number.isFinite(got), `${fn.name} case ${i}`).toBe(true);
          const error = Math.abs(got - want[k]!);
          worst = Math.max(worst, error);
          use = Math.max(use, error / (fn.absolute + fn.relative * Math.abs(want[k]!)));
          largest = Math.max(largest, Math.abs(want[k]!));
        }
      });
      console.info(`[multiscatter-energy-compensation gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }
});
