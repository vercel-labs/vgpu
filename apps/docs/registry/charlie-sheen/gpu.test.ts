/**
 * `charlie-sheen.wgsl` against the CPU twins on the native adapter, through `sample-probe.wgsl`: 128
 * pseudo-random cases (fixed seed) and the edges per function (grazing and peak half vectors, alpha at
 * both ends and out of range); pass when |gpu - cpu| <= 1e-6 + 2e-5 |cpu| (1e-4 |cpu| where pow is
 * involved; exact for the table uv). The uploaded table is read back and compared with
 * charlieSheenTableCpu within half-float rounding. The CPU gets the f32-rounded inputs the shader gets.
 * Skipped with a message when no native adapter can be acquired, failed instead in the GPU job of CI.
 * Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init } from 'vgpu/node';

import {
  charlieSheenBaseScaleCpu,
  charlieSheenCpu,
  charlieSheenDistributionCpu,
  charlieSheenTableCpu,
  charlieSheenVisibilityCpu,
  createCharlieSheenTable,
} from './charlie-sheen';
import {
  DEFAULT_CASE,
  MODE_BASE_SCALE,
  MODE_DISTRIBUTION,
  MODE_SHEEN,
  MODE_TABLE_UV,
  MODE_VISIBILITY,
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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of charlie-sheen were skipped, not run`);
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
  const list = Array.from({ length: 128 }, (): ProbeCase => ({
    sheenColor: [next(), next(), next()],
    nh: next(),
    nv: 0.02 + 0.98 * next(),
    nl: 0.02 + 0.98 * next(),
    alpha: 0.02 + 0.98 * next(),
    lambdaView: 10 * next() ** 2,
    lambdaLight: 10 * next() ** 2,
    albedo: next(),
    _pad0: 0,
    _pad1: 0,
  }));
  return [...list, { ...DEFAULT_CASE, nh: 0 }, { ...DEFAULT_CASE, nh: 0.999, alpha: 0.05 }, { ...DEFAULT_CASE, alpha: 1, nh: 0.2 }, { ...DEFAULT_CASE, nv: 1.3, alpha: -0.2 }];
}

const one = (x: number): [number, number, number] => [x, 0, 0];

// The shader keeps alpha above 0.01; the twin rejects alpha outside (0, 1], so the cases pass it clamped.
const alphaOf = (a: number) => Math.min(Math.max(a, 0.01), 1);

const FUNCTIONS = [
  { name: 'charlieSheenDistribution', mode: MODE_DISTRIBUTION, cpu: (c: ProbeCase) => one(charlieSheenDistributionCpu(c.nh, alphaOf(c.alpha))), channels: 1, relative: 1e-4 },
  { name: 'charlieSheenVisibility', mode: MODE_VISIBILITY, cpu: (c: ProbeCase) => one(charlieSheenVisibilityCpu(c.nv, c.nl, c.lambdaView, c.lambdaLight)), channels: 1, relative: 2e-5 },
  { name: 'charlieSheen', mode: MODE_SHEEN, cpu: (c: ProbeCase) => one(charlieSheenCpu(c.nh, c.nv, c.nl, alphaOf(c.alpha), c.lambdaView, c.lambdaLight)), channels: 1, relative: 1e-4 },
  { name: 'charlieSheenTableUv', mode: MODE_TABLE_UV, cpu: (c: ProbeCase) => [Math.min(Math.max(c.nv, 0), 1), Math.min(Math.max(c.alpha, 0), 1), 0], channels: 2, relative: 0 },
  { name: 'charlieSheenBaseScale', mode: MODE_BASE_SCALE, cpu: (c: ProbeCase) => one(charlieSheenBaseScaleCpu(c.albedo, c.sheenColor)), channels: 1, relative: 2e-5 },
] as const;

describe('charlie-sheen on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the edges match the CPU twin`, async (g) => {
      const list = cases(0x5e1 + fn.mode);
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
          use = Math.max(use, error / (1e-6 + fn.relative * Math.abs(want[k]!)));
          largest = Math.max(largest, Math.abs(want[k]!));
        }
      });
      console.info(`[charlie-sheen gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }

  gpuTest('the uploaded table matches charlieSheenTableCpu within the rgba16float rounding', async (g) => {
    const table = createCharlieSheenTable(g, { size: 8, steps: 16 });
    try {
      frame(g, () => {});
      const got = await table.texture.readFloats({ mipLevel: 0, region: 'all' });
      const want = charlieSheenTableCpu(8, 16);
      let worst = 0;
      want.forEach((x, i) => {
        worst = Math.max(worst, Math.abs(got[i]! - x) / Math.max(Math.abs(x), 6e-5));
      });
      console.info(`[charlie-sheen gpu] table upload: worst relative error ${worst.toExponential(2)}`);
      expect(worst).toBeLessThanOrEqual(4.9e-4);
    } finally {
      table.dispose();
    }
  });
});
