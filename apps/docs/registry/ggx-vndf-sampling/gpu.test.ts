/**
 * Every function of `ggx-vndf-sampling.wgsl` against its CPU twin (`ggx-vndf-sampling.ts`) on the native
 * adapter, through `sample-probe.wgsl`:
 *   (a) the worked values of the contract,
 *   (b) 512 pseudo-random cases per function with a fixed seed: views over the upper hemisphere down to
 *       2 degrees above the horizon, alpha 0.02..1 on each axis, u in [0, 1),
 *   (c) the densities at sampled normals and reflections (where they are largest),
 *   (d) the edges: V = up (the T1 fallback), u = 0, grazing views, a light opposite the view,
 *   (e) the rim of the disc (u1 near 1), where f32 loses digits: samples within 5e-4 there.
 * Samples (unit vectors) pass when |gpu - cpu| <= 2e-5 per component; densities when |gpu - cpu| <=
 * 1e-6 + 1e-4 |cpu|. The CPU gets the f32-rounded inputs. Skipped with a message when no native adapter
 * can be acquired, failed instead in the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  ggxReflectionPdfCpu,
  ggxSampleReflectionCpu,
  ggxSampleVisibleNormalCpu,
  ggxVisibleNormalMaskingCpu,
  ggxVisibleNormalPdfCpu,
  type Vec3,
} from './ggx-vndf-sampling';
import {
  MODE_MASKING,
  MODE_NORMAL_PDF,
  MODE_REFLECTION_PDF,
  MODE_SAMPLE_NORMAL,
  MODE_SAMPLE_REFLECTION,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

const SAMPLE_ABSOLUTE = 2e-5;
const ABSOLUTE = 1e-6;
const RELATIVE = 1e-4;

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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of ggx-vndf-sampling were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

const FUNCTIONS = [
  { name: 'ggxSampleVisibleNormal', mode: MODE_SAMPLE_NORMAL, channels: 3, sample: true, cpu: (c: ProbeCase) => ggxSampleVisibleNormalCpu(c.view, c.alpha, c.u) },
  { name: 'ggxVisibleNormalMasking', mode: MODE_MASKING, channels: 1, sample: false, cpu: (c: ProbeCase): Vec3 => [ggxVisibleNormalMaskingCpu(c.view, c.alpha), 0, 0] },
  { name: 'ggxVisibleNormalPdf', mode: MODE_NORMAL_PDF, channels: 1, sample: false, cpu: (c: ProbeCase): Vec3 => [ggxVisibleNormalPdfCpu(c.view, c.other, c.alpha), 0, 0] },
  { name: 'ggxSampleReflection', mode: MODE_SAMPLE_REFLECTION, channels: 3, sample: true, cpu: (c: ProbeCase) => ggxSampleReflectionCpu(c.view, c.alpha, c.u) },
  { name: 'ggxReflectionPdf', mode: MODE_REFLECTION_PDF, channels: 1, sample: false, cpu: (c: ProbeCase): Vec3 => [ggxReflectionPdfCpu(c.view, c.other, c.alpha), 0, 0] },
] as const;

type Fn = (typeof FUNCTIONS)[number];

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function upper(next: () => number): Vec3 {
  const z = 0.035 + 0.965 * next();
  const phi = next() * 2 * Math.PI;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

/** Random cases; the `other` vector is a sampled normal or reflection (2 in 3) or a random direction. */
function randomCases(seed: number, mode: number): ProbeCase[] {
  const next = random(seed);
  return Array.from({ length: 512 }, (): ProbeCase => {
    const view = upper(next);
    const alpha: [number, number] = [0.02 + 0.98 * next(), 0.02 + 0.98 * next()];
    const u: [number, number] = [next(), next()];
    let other = upper(next);
    if (next() < 2 / 3) other = mode === MODE_REFLECTION_PDF ? ggxSampleReflectionCpu(view, alpha, [next(), next()]) : ggxSampleVisibleNormalCpu(view, alpha, [next(), next()]);
    return { view, other, alpha, u };
  });
}

const EDGES: ProbeCase[] = [
  { view: [0, 0, 1], other: [0, 0, 1], alpha: [0.5, 0.5], u: [0, 0] },
  { view: [0.9993908, 0, 0.0348995], other: [0.6, 0, 0.8], alpha: [0.1, 0.1], u: [0.5, 0.25] },
  { view: [0.6, 0, 0.8], other: [-0.6, 0, -0.8], alpha: [0.5, 0.5], u: [0.75, 0.5] },
  { view: [0, 0.6, 0.8], other: [0, -0.6, 0.8], alpha: [1, 1], u: [0.25, 0.75] },
];

/**
 * The rim of the sampled disc, u1 near 1: t1 near 1 and sqrt(1 - t1^2) keeps few f32 digits, so the
 * sample moves by up to about 1e-4 between GPU and CPU. Compared with 5e-4 instead of 2e-5.
 */
const RIM: ProbeCase[] = [
  { view: [0, 0, 1], other: [0.6, 0, 0.8], alpha: [0.3, 0.8], u: [0.999999, 0.999999] },
  { view: [0.6, 0, 0.8], other: [0.6, 0, 0.8], alpha: [0.5, 0.2], u: [0.99999, 0.5] },
];
const RIM_SAMPLE_ABSOLUTE = 5e-4;

async function compare(g: NodeGpu, fn: Fn, cases: readonly ProbeCase[], label: string, sampleAbsolute = SAMPLE_ABSOLUTE) {
  const results = await runProbe(g, cases, fn.mode);
  let worst = 0;
  let use = 0;
  let largest = 0;
  let notFinite = 0;
  cases.forEach((original, i) => {
    const want = fn.cpu(roundedCase(original));
    for (let k = 0; k < fn.channels; k++) {
      const got = results[i]![k]!;
      if (!Number.isFinite(got) || !Number.isFinite(want[k]!)) {
        notFinite++;
        continue;
      }
      const error = Math.abs(got - want[k]!);
      worst = Math.max(worst, error);
      use = Math.max(use, error / (fn.sample ? sampleAbsolute : ABSOLUTE + RELATIVE * Math.abs(want[k]!)));
      largest = Math.max(largest, Math.abs(want[k]!));
    }
  });
  console.info(
    `[ggx-vndf-sampling gpu] ${fn.name} ${label}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)}, largest value ${largest.toPrecision(4)} (${cases.length} cases)`,
  );
  return { worst, use, largest, notFinite };
}

describe('ggx-vndf-sampling on the GPU', () => {
  gpuTest('worked values: V = up, u = (0.25, 0), alpha 1 and 0.5', async (g) => {
    const cases: ProbeCase[] = [
      { view: [0, 0, 1], other: [0.5, 0, Math.sqrt(0.75)], alpha: [1, 1], u: [0.25, 0] },
      { view: [0, 0, 1], other: [0.2773501, 0, 0.9607689], alpha: [0.5, 0.5], u: [0.25, 0] },
    ];
    const normals = await runProbe(g, cases, MODE_SAMPLE_NORMAL);
    const pdfs = await runProbe(g, cases, MODE_NORMAL_PDF);
    const near = (got: number, want: number) => expect(Math.abs(got - want), `${got} against ${want}`).toBeLessThanOrEqual(3e-6);
    [0.5, 0, Math.sqrt(0.75)].forEach((x, i) => near(normals[0]![i]!, x));
    [0.2773501, 0, 0.9607689].forEach((x, i) => near(normals[1]![i]!, x));
    near(pdfs[0]![0], 0.2756644);
    near(pdfs[1]![0], 0.8075619);
  });

  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: 512 random cases and the edges match the CPU twin`, async (g) => {
      for (const [label, cases, sampleAbsolute] of [
        ['random', randomCases(0x7d1f + fn.mode, fn.mode), SAMPLE_ABSOLUTE],
        ['edges', EDGES, SAMPLE_ABSOLUTE],
        ['rim', RIM, RIM_SAMPLE_ABSOLUTE],
      ] as const) {
        const measured = await compare(g, fn, cases, label, sampleAbsolute);
        expect(measured.notFinite, 'non-finite results').toBe(0);
        expect(measured.use, `${fn.name} ${label}: worst error ${measured.worst}`).toBeLessThanOrEqual(1);
        expect(measured.largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
      }
    });
  }
});
