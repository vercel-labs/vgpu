/**
 * Every function of `ggx-microfacet-brdf.wgsl` against its CPU twin (`ggx-microfacet-brdf.ts`) on the
 * native adapter, through `sample-probe.wgsl`:
 *   (a) the worked values of the contract, also against the hand-computed numbers,
 *   (b) 256 pseudo-random inputs per function with a fixed seed (alpha 0.05..1, directions over the
 *       sphere, so some lie below the surface),
 *   (c) 128 inputs inside the specular lobe (H within 2 alpha radians of N), where D is largest,
 *   (d) the edges: grazing angles, the light below the surface, V = -L, alpha 1.
 * Pass when |gpu - cpu| <= 1e-6 + 2e-5 |cpu| per component (2e-4 |cpu| inside the lobe, where 1 - nh^2
 * loses f32 digits). The CPU gets the f32-rounded inputs the shader gets. Skipped with a message when no
 * native adapter can be acquired, failed instead in the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  ggxAlphaFromRoughness,
  ggxAnisotropicDistributionCpu,
  ggxAnisotropicSpecularCpu,
  ggxAnisotropicVisibilityCpu,
  ggxBurleyDiffuseCpu,
  ggxDistributionCpu,
  ggxSchlickFresnelCpu,
  ggxSchlickFresnelRgbCpu,
  ggxSmithG1Cpu,
  ggxSpecularCpu,
  ggxVisibilityCpu,
  type Vec3,
} from './ggx-microfacet-brdf';
import {
  DEFAULT_CASE,
  MODE_ALPHA,
  MODE_ANISOTROPIC_DISTRIBUTION,
  MODE_ANISOTROPIC_SPECULAR,
  MODE_ANISOTROPIC_VISIBILITY,
  MODE_BURLEY,
  MODE_DISTRIBUTION,
  MODE_FRESNEL,
  MODE_FRESNEL_RGB,
  MODE_SMITH_G1,
  MODE_SPECULAR,
  MODE_VISIBILITY,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

const ABSOLUTE = 1e-6;
const RELATIVE = 2e-5;
const LOBE_RELATIVE = 2e-4;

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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of ggx-microfacet-brdf were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

const one = (x: number): Vec3 => [x, 0, 0];

const FUNCTIONS = [
  { name: 'ggxDistribution', mode: MODE_DISTRIBUTION, channels: 1, cpu: (c: ProbeCase) => one(ggxDistributionCpu(c.normal, c.light, c.alpha)) },
  { name: 'ggxVisibility', mode: MODE_VISIBILITY, channels: 1, cpu: (c: ProbeCase) => one(ggxVisibilityCpu(c.nv, c.nl, c.alpha)) },
  { name: 'ggxSmithG1', mode: MODE_SMITH_G1, channels: 1, cpu: (c: ProbeCase) => one(ggxSmithG1Cpu(c.nv, c.alpha)) },
  { name: 'ggxSchlickFresnel', mode: MODE_FRESNEL, channels: 1, cpu: (c: ProbeCase) => one(ggxSchlickFresnelCpu(c.cosTheta, c.f0[0])) },
  { name: 'ggxSchlickFresnelRgb', mode: MODE_FRESNEL_RGB, channels: 3, cpu: (c: ProbeCase) => ggxSchlickFresnelRgbCpu(c.cosTheta, c.f0) },
  { name: 'ggxBurleyDiffuse', mode: MODE_BURLEY, channels: 1, cpu: (c: ProbeCase) => one(ggxBurleyDiffuseCpu(c.nv, c.nl, c.lh, c.roughness)) },
  { name: 'ggxSpecular', mode: MODE_SPECULAR, channels: 3, cpu: (c: ProbeCase) => ggxSpecularCpu(c.normal, c.view, c.light, c.alpha, c.f0) },
  {
    name: 'ggxAnisotropicDistribution',
    mode: MODE_ANISOTROPIC_DISTRIBUTION,
    channels: 1,
    cpu: (c: ProbeCase) => one(ggxAnisotropicDistributionCpu(c.light, c.alpha2)),
  },
  {
    name: 'ggxAnisotropicVisibility',
    mode: MODE_ANISOTROPIC_VISIBILITY,
    channels: 1,
    cpu: (c: ProbeCase) => one(ggxAnisotropicVisibilityCpu(c.view, c.light, c.alpha2)),
  },
  { name: 'ggxAlphaFromRoughness', mode: MODE_ALPHA, channels: 1, cpu: (c: ProbeCase) => one(ggxAlphaFromRoughness(c.roughness)) },
  {
    name: 'ggxAnisotropicSpecular',
    mode: MODE_ANISOTROPIC_SPECULAR,
    channels: 3,
    cpu: (c: ProbeCase) => ggxAnisotropicSpecularCpu(c.view, c.light, c.alpha2, c.f0),
  },
] as const;

type Fn = (typeof FUNCTIONS)[number];

async function compare(g: NodeGpu, fn: Fn, cases: readonly ProbeCase[], label: string, relative: number) {
  const results = await runProbe(g, cases, fn.mode);
  let worst = 0;
  let worstRelative = 0;
  let use = 0;
  let largest = 0;
  let notFinite = 0;
  cases.forEach((original, i) => {
    const expected = fn.cpu(roundedCase(original));
    for (let k = 0; k < fn.channels; k++) {
      const want = expected[k]!;
      const got = results[i]![k]!;
      if (!Number.isFinite(got) || !Number.isFinite(want)) {
        notFinite++;
        continue;
      }
      const error = Math.abs(got - want);
      worst = Math.max(worst, error);
      worstRelative = Math.max(worstRelative, error / Math.max(Math.abs(want), 1e-6));
      use = Math.max(use, error / (ABSOLUTE + relative * Math.abs(want)));
      largest = Math.max(largest, Math.abs(want));
    }
  });
  console.info(
    `[ggx-microfacet-brdf gpu] ${fn.name} ${label}: worst |gpu - cpu| = ${worst.toExponential(2)}, worst relative = ${worstRelative.toExponential(2)}, tolerance use = ${use.toFixed(3)}, largest value ${largest.toPrecision(4)} (${cases.length} cases)`,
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

function unit(next: () => number, upper = false): Vec3 {
  const z = upper ? next() * 0.98 + 0.02 : next() * 2 - 1;
  const phi = next() * 2 * Math.PI;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

/**
 * Random cases over every argument; 3 in 4 directions above the surface (all of them for the anisotropic
 * visibility, whose contract asks for local view and light with z > 0).
 */
function randomCases(seed: number, allUpper = false): ProbeCase[] {
  const next = random(seed);
  return Array.from({ length: 256 }, (): ProbeCase => {
    const upper = next() < 0.75 || allUpper;
    return {
      normal: unit(next, true),
      view: unit(next, upper),
      light: unit(next, upper),
      f0: [next(), next(), next()],
      alpha: 0.05 + 0.95 * next(),
      alpha2: [0.05 + 0.95 * next(), 0.05 + 0.95 * next()],
      roughness: next(),
      nv: 0.01 + 0.99 * next(),
      nl: 0.01 + 0.99 * next(),
      lh: next(),
      cosTheta: next() * 1.2 - 0.1,
    };
  });
}

/** Cases inside the specular lobe: N up, H within 2 alpha radians of it, L = reflect(-V, H). */
function lobeCases(seed: number): ProbeCase[] {
  const next = random(seed);
  return Array.from({ length: 128 }, (): ProbeCase => {
    const alpha = 0.02 + 0.3 * next();
    const theta = 2 * alpha * next();
    const phi = next() * 2 * Math.PI;
    const h: Vec3 = [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)];
    const view = unit(next, true);
    const vh = view[0] * h[0] + view[1] * h[1] + view[2] * h[2];
    const light: Vec3 = [2 * vh * h[0] - view[0], 2 * vh * h[1] - view[1], 2 * vh * h[2] - view[2]];
    return { ...DEFAULT_CASE, normal: [0, 0, 1], view, light: light[2] > 0.02 ? light : h, alpha, alpha2: [alpha, 2 * alpha] };
  });
}

const EDGES: ProbeCase[] = [
  { ...DEFAULT_CASE },
  { ...DEFAULT_CASE, view: [1, 0, 0], light: [-1, 0, 0], nv: 1e-4, nl: 1e-4, cosTheta: 0 },
  { ...DEFAULT_CASE, light: [0, 0.6, -0.8], view: [0.6, 0, 0.8] },
  { ...DEFAULT_CASE, view: [0.6, 0, 0.8], light: [-0.6, 0, -0.8] },
  { ...DEFAULT_CASE, alpha: 1, alpha2: [1, 1], roughness: 1, view: [0.8, 0, 0.6], light: [0, 0.8, 0.6], lh: 0.2, cosTheta: -0.5 },
  { ...DEFAULT_CASE, view: [0, -0.6, -0.8], light: [0.6, 0, 0.8] },
];

describe('ggx-microfacet-brdf on the GPU', () => {
  gpuTest('worked values against the hand-computed numbers', async (g) => {
    const head = { ...DEFAULT_CASE };
    const [d] = await runProbe(g, [head], MODE_DISTRIBUTION);
    const [vis] = await runProbe(g, [{ ...head, nv: 0.5, nl: 0.5, alpha: 0.5 }], MODE_VISIBILITY);
    const [g1] = await runProbe(g, [{ ...head, nv: 0.5, alpha: 0.5 }], MODE_SMITH_G1);
    const [fresnel] = await runProbe(g, [{ ...head, cosTheta: 0.5 }], MODE_FRESNEL);
    const [burley] = await runProbe(g, [{ ...head, nv: 0.5, nl: 0.5, roughness: 1 }], MODE_BURLEY);
    const [specular] = await runProbe(g, [head], MODE_SPECULAR);
    const near = (got: number, want: number) => expect(Math.abs(got - want), `${got} against ${want}`).toBeLessThanOrEqual(2e-6 * Math.max(1, want));
    near(d![0], 5.0929582);
    near(vis![0], 0.7559289);
    near(g1![0], 0.8610017);
    near(fresnel![0], 0.07);
    near(burley![0], 0.348851);
    specular!.forEach((x) => near(x, 0.0509296));
  });

  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs, the lobe and the edges match the CPU twin`, async (g) => {
      for (const [label, cases, relative] of [
        ['random', randomCases(0xb2df + fn.mode, fn.mode === MODE_ANISOTROPIC_VISIBILITY), RELATIVE],
        ['lobe', lobeCases(0x10be + fn.mode), LOBE_RELATIVE],
        ['edges', fn.mode === MODE_ANISOTROPIC_VISIBILITY ? EDGES.filter((c) => c.view[2] > 0 && c.light[2] > 0) : EDGES, RELATIVE],
      ] as const) {
        const measured = await compare(g, fn, cases, label, relative);
        expect(measured.notFinite, 'non-finite results').toBe(0);
        expect(measured.use, `${fn.name} ${label}: worst error ${measured.worst}`).toBeLessThanOrEqual(1);
        expect(measured.largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
      }
    });
  }
});
