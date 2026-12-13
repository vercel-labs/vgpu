/**
 * Every function of `oklab-color.wgsl` against its CPU twin (`oklab-color.ts`) on the native adapter,
 * through `sample-probe.wgsl`:
 *   (a) the worked values of the contract, also against the hand-computed numbers,
 *   (b) 256 pseudo-random inputs per function with a fixed seed, linear colours in -0.2..1.5 (out of
 *       gamut included) and the Oklab colours they give,
 *   (c) the edges: black, white, exact zeros, negative components, a grey (hue 0), hue near +-pi.
 * Pass when |gpu - cpu| <= 4e-6 + 4e-6 |cpu| per component (hues compared modulo 2 pi, not at all where
 * 0 < chroma <= 1e-3; an exact grey must have hue 0). The CPU gets the f32-rounded inputs the shader gets. Skipped with a message when no
 * native adapter can be acquired, failed instead in the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  linearSrgbFromOklabCpu,
  oklabCbrtCpu,
  oklabFromLinearSrgbCpu,
  oklabFromOklchCpu,
  oklabLinearFromSrgb,
  oklabMixCpu,
  oklabSrgbFromLinear,
  oklchFromOklabCpu,
  type Vec3,
} from './oklab-color';
import {
  MODE_CBRT,
  MODE_FROM_LINEAR_SRGB,
  MODE_LINEAR_FROM_SRGB,
  MODE_MIX,
  MODE_OKLAB_FROM_OKLCH,
  MODE_OKLCH_FROM_OKLAB,
  MODE_SRGB_FROM_LINEAR,
  MODE_TO_LINEAR_SRGB,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

const ABSOLUTE = 4e-6;
const RELATIVE = 4e-6;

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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of oklab-color were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

const FUNCTIONS = [
  { name: 'oklabCbrt', mode: MODE_CBRT, cpu: (c: Required<ProbeCase>) => oklabCbrtCpu(c.first) },
  { name: 'oklabFromLinearSrgb', mode: MODE_FROM_LINEAR_SRGB, cpu: (c: Required<ProbeCase>) => oklabFromLinearSrgbCpu(c.first) },
  { name: 'linearSrgbFromOklab', mode: MODE_TO_LINEAR_SRGB, cpu: (c: Required<ProbeCase>) => linearSrgbFromOklabCpu(c.first) },
  { name: 'oklchFromOklab', mode: MODE_OKLCH_FROM_OKLAB, cpu: (c: Required<ProbeCase>) => oklchFromOklabCpu(c.first) },
  { name: 'oklabFromOklch', mode: MODE_OKLAB_FROM_OKLCH, cpu: (c: Required<ProbeCase>) => oklabFromOklchCpu(c.first) },
  { name: 'oklabMix', mode: MODE_MIX, cpu: (c: Required<ProbeCase>) => oklabMixCpu(c.first, c.second, c.t) },
  { name: 'oklabLinearFromSrgb', mode: MODE_LINEAR_FROM_SRGB, cpu: (c: Required<ProbeCase>) => oklabLinearFromSrgb(c.first) },
  { name: 'oklabSrgbFromLinear', mode: MODE_SRGB_FROM_LINEAR, cpu: (c: Required<ProbeCase>) => oklabSrgbFromLinear(c.first) },
] as const;

/** Largest |gpu - cpu| over the cases, and the largest share of the tolerance used (at most 1 passes). */
async function compare(g: NodeGpu, fn: (typeof FUNCTIONS)[number], cases: readonly ProbeCase[], label: string) {
  const results = await runProbe(g, cases, fn.mode);
  let worst = 0;
  let use = 0;
  let largest = 0;
  let notFinite = 0;
  cases.forEach((original, i) => {
    const c = roundedCase(original);
    const expected = fn.cpu(c);
    const actual = results[i]!;
    for (let k = 0; k < 3; k++) {
      const want = expected[k]!;
      const got = actual[k]!;
      if (!Number.isFinite(got)) {
        notFinite++;
        continue;
      }
      let error = Math.abs(got - want);
      if (fn.mode === MODE_OKLCH_FROM_OKLAB && k === 2) {
        // Hue: 0 for an exact grey (the contract), modulo 2 pi otherwise, and not compared for colours with
        // almost no chroma, where f32 rounding of a and b decides it.
        if (expected[1]! <= 1e-3 && expected[1]! !== 0) continue;
        error = Math.min(error, Math.abs(error - 2 * Math.PI));
      }
      worst = Math.max(worst, error);
      use = Math.max(use, error / (ABSOLUTE + RELATIVE * Math.abs(want)));
      largest = Math.max(largest, Math.abs(want));
    }
  });
  console.info(
    `[oklab-color gpu] ${fn.name} ${label}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)}, largest value ${largest.toPrecision(4)} (${cases.length} cases)`,
  );
  return { worst, use, largest, notFinite };
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomCases(seed: number, mode: number): ProbeCase[] {
  const next = random(seed);
  const colour = (): Vec3 => [next() * 1.7 - 0.2, next() * 1.7 - 0.2, next() * 1.7 - 0.2];
  return Array.from({ length: 256 }, (): ProbeCase => {
    switch (mode) {
      case MODE_CBRT:
        return { first: [next() * 4 - 2, next() * 0.02 - 0.01, next() * 100] };
      case MODE_TO_LINEAR_SRGB:
      case MODE_OKLCH_FROM_OKLAB:
        return { first: oklabFromLinearSrgbCpu(colour()) };
      case MODE_OKLAB_FROM_OKLCH:
        return { first: [next(), next() * 0.4, next() * 2 * Math.PI - Math.PI] };
      case MODE_MIX:
        return { first: colour(), second: colour(), t: next() * 1.4 - 0.2 };
      case MODE_LINEAR_FROM_SRGB:
      case MODE_SRGB_FROM_LINEAR:
        return { first: [next() * 1.4 - 0.2, next() * 0.01, next()] };
      default:
        return { first: colour() };
    }
  });
}

const EDGES: Record<number, ProbeCase[]> = {
  [MODE_CBRT]: [{ first: [0, 0, 0] }, { first: [-1e-30, 1e-30, -0] }, { first: [1, -8, 27] }],
  [MODE_FROM_LINEAR_SRGB]: [{ first: [0, 0, 0] }, { first: [1, 1, 1] }, { first: [-0.1, 0.5, 1.2] }, { first: [1e-6, 1e-6, 1e-6] }],
  [MODE_TO_LINEAR_SRGB]: [{ first: [0, 0, 0] }, { first: [1, 0, 0] }, { first: [0.5, -0.3, 0.3] }],
  [MODE_OKLCH_FROM_OKLAB]: [{ first: [0.5, 0, 0] }, { first: [0.5, -0.1, 1e-5] }, { first: [0.5, -0.1, -1e-5] }, { first: [0.7, 0, -0.2] }],
  [MODE_OKLAB_FROM_OKLCH]: [{ first: [0.5, 0, 1] }, { first: [0.5, 0.2, Math.PI] }, { first: [0.5, 0.2, -Math.PI / 2] }],
  [MODE_LINEAR_FROM_SRGB]: [{ first: [0, 1, 0.04045] }, { first: [0.5, -0.5, 0.2] }],
  [MODE_SRGB_FROM_LINEAR]: [{ first: [0, 1, 0.0031308] }, { first: [0.21404114, -0.21404114, 0.5] }],
  [MODE_MIX]: [
    { first: [0, 0, 1], second: [1, 1, 0], t: 0 },
    { first: [0, 0, 1], second: [1, 1, 0], t: 1 },
    { first: [0, 0, 0], second: [1, 1, 1], t: 0.5 },
    { first: [1, 0, 0], second: [0, 0, 1], t: 2 },
  ],
};

describe('oklab-color on the GPU', () => {
  gpuTest('worked values: grey 0.18 and pure red, against the hand-computed numbers', async (g) => {
    const [grey, red] = await runProbe(g, [{ first: [0.18, 0.18, 0.18] }, { first: [1, 0, 0] }], MODE_FROM_LINEAR_SRGB);
    const [lch] = await runProbe(g, [{ first: [0.6279554, 0.2248631, 0.1258463] }], MODE_OKLCH_FROM_OKLAB);
    const close = (a: Vec3, b: Vec3) => a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${a} against ${b}`).toBeLessThanOrEqual(2e-6));
    close(grey!, [0.5646216, 0, 2.1e-8]);
    close(red!, [0.6279554, 0.2248631, 0.1258463]);
    close(lch!, [0.6279554, 0.2576833, 0.5102275]);
  });

  gpuTest('oklchFromOklab returns hues in (-pi, pi], not taken modulo 2 pi', async (g) => {
    // Hues all around the circle, including just below and at +-pi.
    const cases: ProbeCase[] = [];
    for (let i = 0; i < 64; i++) {
      const h = -Math.PI + ((i + 0.5) / 64) * 2 * Math.PI;
      cases.push({ first: [0.6, 0.15 * Math.cos(h), 0.15 * Math.sin(h)] });
    }
    cases.push({ first: [0.5, -0.1, 1e-5] }, { first: [0.5, -0.1, -1e-5] }, { first: [0.5, -0.2, 0] });
    const results = await runProbe(g, cases, MODE_OKLCH_FROM_OKLAB);
    results.forEach((r, i) => {
      expect(r[2], `case ${i}: hue ${r[2]}`).toBeGreaterThan(-Math.PI - 1e-6);
      expect(r[2], `case ${i}: hue ${r[2]}`).toBeLessThanOrEqual(Math.PI + 1e-6);
      const want = oklchFromOklabCpu(roundedCase(cases[i]!).first)[2];
      expect(Math.abs(r[2] - want), `case ${i}: hue ${r[2]} against ${want}, compared without modulo`).toBeLessThan(1e-5);
    });
  });

  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: 256 random inputs and the edges match the CPU twin`, async (g) => {
      for (const [label, cases] of [
        ['random', randomCases(0x5eed + fn.mode, fn.mode)],
        ['edges', EDGES[fn.mode]!],
      ] as const) {
        const measured = await compare(g, fn, cases, label);
        expect(measured.notFinite, 'non-finite results').toBe(0);
        expect(measured.use, `${fn.name} ${label}: worst error ${measured.worst}`).toBeLessThanOrEqual(1);
        expect(measured.largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
      }
    });
  }
});
