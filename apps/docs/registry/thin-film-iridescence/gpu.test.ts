/**
 * `thin-film-iridescence.wgsl` against the CPU twins on the native adapter, through `sample-probe.wgsl`:
 * 128 pseudo-random cases (fixed seed) and the edges per function (no film, quarter wave, conductor,
 * grazing, total internal reflection). Pass when |gpu - cpu| <= 1e-4 + 1e-4 |cpu| for the reflectance
 * and the RGB (the phase 4 pi eta d cos / lambda reaches about 80 radians, where an f32 phase and the
 * GPU's sin and cos keep about 5 digits; measured 3e-5),
 * 1e-6 + 2e-5 |cpu| otherwise. The CPU gets the f32-rounded inputs the shader gets. Skipped with a
 * message when no native adapter can be acquired, failed instead in the GPU job of CI. Each run prints
 * the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  thinFilmBaseIndexCpu,
  thinFilmColorMatchingCpu,
  thinFilmComplexDivCpu,
  thinFilmComplexSqrtCpu,
  thinFilmFresnelCpu,
  thinFilmReflectanceCpu,
  thinFilmXyzToRgbCpu,
} from './thin-film-iridescence';
import {
  DEFAULT_CASE,
  MODE_BASE_INDEX,
  MODE_COLOR_MATCHING,
  MODE_COMPLEX_DIV,
  MODE_COMPLEX_SQRT,
  MODE_FRESNEL,
  MODE_REFLECTANCE,
  MODE_XYZ_TO_RGB,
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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of thin-film-iridescence were skipped, not run`);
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
    const metal = next() < 0.4;
    return {
      etaBase: metal ? [0.2 + 2 * next(), 0.2 + 2 * next(), 0.2 + 2 * next()] : [1 + next(), 1 + next(), 1 + next()],
      wavelength: 380 + 400 * next(),
      kappaBase: metal ? [4 * next(), 4 * next(), 4 * next()] : [0, 0, 0],
      cosTheta: next(),
      thickness: 1200 * next(),
      etaFilm: 1.1 + next(),
      _pad0: 0,
      _pad1: 0,
    };
  });
  const quarter = 550 / (4 * Math.sqrt(1.5));
  return [
    ...list,
    { ...DEFAULT_CASE, thickness: 0 },
    { ...DEFAULT_CASE, etaFilm: Math.sqrt(1.5), thickness: quarter },
    { ...DEFAULT_CASE, etaBase: [0.27, 0.27, 0.27], kappaBase: [2.78, 2.78, 2.78] },
    { ...DEFAULT_CASE, cosTheta: 0 },
    { ...DEFAULT_CASE, etaFilm: 0.8, cosTheta: 0.1 },
    { ...DEFAULT_CASE, wavelength: 300, etaBase: [3, 2, 1] },
    { ...DEFAULT_CASE, wavelength: 800, etaBase: [3, 2, 1] },
  ];
}

const one = (x: number): [number, number, number] => [x, 0, 0];

const FUNCTIONS = [
  { name: 'thinFilmReflectance', mode: MODE_REFLECTANCE, channels: 1, absolute: 1e-4, relative: 1e-4, cpu: (c: ProbeCase) => one(thinFilmReflectanceCpu(c.wavelength, c.cosTheta, c.thickness, c.etaFilm, c.etaBase[1], c.kappaBase[1])) },
  { name: 'thinFilmFresnel', mode: MODE_FRESNEL, channels: 3, absolute: 1e-4, relative: 1e-4, cpu: (c: ProbeCase) => thinFilmFresnelCpu(c.cosTheta, c.thickness, c.etaFilm, c.etaBase, c.kappaBase) },
  { name: 'thinFilmColorMatching', mode: MODE_COLOR_MATCHING, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => thinFilmColorMatchingCpu(c.wavelength) },
  { name: 'thinFilmXyzToRgb', mode: MODE_XYZ_TO_RGB, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => thinFilmXyzToRgbCpu(c.etaBase) },
  { name: 'thinFilmBaseIndex', mode: MODE_BASE_INDEX, channels: 1, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => one(thinFilmBaseIndexCpu(c.wavelength, c.etaBase)) },
  {
    name: 'thinFilmComplexSqrt (all four quadrants)',
    mode: MODE_COMPLEX_SQRT,
    channels: 2,
    absolute: 1e-6,
    relative: 2e-5,
    cpu: (c: ProbeCase) => [...thinFilmComplexSqrtCpu([c.etaBase[0], c.etaBase[1]]), 0],
    signed: true,
  },
  {
    name: 'thinFilmComplexDiv',
    mode: MODE_COMPLEX_DIV,
    channels: 2,
    absolute: 1e-6,
    relative: 2e-5,
    cpu: (c: ProbeCase) => [...thinFilmComplexDivCpu([c.etaBase[0], c.etaBase[1]], [c.kappaBase[0], c.kappaBase[1]]), 0],
    signed: true,
  },
] as const;

describe('thin-film-iridescence on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the edges match the CPU twin`, async (g) => {
      const signed = 'signed' in fn;
      // The complex helpers get inputs in every quadrant (etaBase.xy, kappaBase.xy from -2 to 2; the divisor is kept from 0).
      const list = cases(0x7f1 + fn.mode).map((c, i) =>
        signed ? { ...c, etaBase: [Math.sin(i * 1.7) * 2, Math.cos(i * 2.3) * 2, 0] as [number, number, number], kappaBase: [Math.abs(Math.sin(i * 0.9)) * 2 + 0.5, Math.cos(i * 1.1) * 2, 0] as [number, number, number] } : c,
      );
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
      console.info(`[thin-film-iridescence gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }
});
