/**
 * Every exported function of `microfacet-water.wgsl` against its CPU twin (`microfacet-water.ts`), on the
 * native adapter, through `sample-probe.wgsl`:
 *   (a) the worked values of the contract, also against the hand-computed numbers,
 *   (b) 200 pseudo-random inputs with a fixed seed,
 *   (c) 50 inputs inside the specular lobe (`L = reflect(-V, H)`, `H` within `2 a` radians of `N`),
 *   (d) the degenerate inputs: V = -L, dot(N, V) < 0, sunDirection.y < 0, sunLight = 0.
 * Pass when |gpu - cpu| <= 1e-3 |cpu| + 1e-6 per channel (1e-2 |cpu| for set (c)). The CPU inputs
 * are the same numbers the shader receives (rounded to f32). Skipped with a message when no native
 * adapter can be acquired. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import {
  MICROFACET_WATER_DEFAULTS,
  microfacetWaterColorCpu,
  microfacetWaterFilteredRoughnessCpu,
  microfacetWaterFresnelCpu,
  microfacetWaterReflectCpu,
  microfacetWaterSunSpecularCpu,
  microfacetWaterWaterCpu,
  type MicrofacetWaterOptions,
} from './microfacet-water';
import {
  MODE_COLOR,
  MODE_FRESNEL,
  MODE_REFLECT,
  MODE_SUN_SPECULAR,
  MODE_WATER,
  createRandom,
  lobeCases,
  randomCases,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';
import roughnessProbeShader from './roughness-probe.wgsl';

type Vec3 = [number, number, number];

const ABSOLUTE = 1e-6;
const TOLERANCE = 1e-3;
const LOBE_TOLERANCE = 1e-2;

const MODES = [
  { name: 'microfacetWaterFresnel', mode: MODE_FRESNEL, channels: 1 },
  { name: 'microfacetWaterReflect', mode: MODE_REFLECT, channels: 3 },
  { name: 'microfacetWaterSunSpecular', mode: MODE_SUN_SPECULAR, channels: 3 },
  { name: 'microfacetWaterWater', mode: MODE_WATER, channels: 3 },
  { name: 'microfacetWaterColor', mode: MODE_COLOR, channels: 3 },
] as const;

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

function cpu(mode: number, c: ProbeCase): number[] {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  switch (mode) {
    case MODE_FRESNEL:
      return [microfacetWaterFresnelCpu(dot(c.normal, c.view), c.shading.f0)];
    case MODE_REFLECT:
      return microfacetWaterReflectCpu(c.normal, c.view);
    case MODE_SUN_SPECULAR:
      return microfacetWaterSunSpecularCpu(c.shading, c.normal, c.view, c.light.sunDirection, c.light.sunLight);
    case MODE_WATER:
      return microfacetWaterWaterCpu(c.shading, c.light, c.normal, c.view, c.height);
    default:
      return microfacetWaterColorCpu(c.shading, c.light, c.normal, c.view, c.height, c.foam);
  }
}

interface Measured {
  /** Largest |gpu - cpu| / (relative |cpu| + 1e-6): at most 1 passes. */
  worstUse: number;
  /** Largest |gpu - cpu| / max(|cpu|, 1e-6). */
  worstRelative: number;
  worstAbsolute: number;
  /** Largest |cpu| compared: a vacuous comparison would have 0 here. */
  largest: number;
  /** Channels where gpu or cpu is not finite. */
  notFinite: number;
}

async function compare(
  gpuDevice: NodeGpu,
  name: string,
  mode: number,
  channels: number,
  cases: readonly ProbeCase[],
  relative: number,
): Promise<Measured> {
  const texels = await runProbe(gpuDevice, cases, mode);
  const measured: Measured = { worstUse: 0, worstRelative: 0, worstAbsolute: 0, largest: 0, notFinite: 0 };
  cases.forEach((original, i) => {
    const expected = cpu(mode, roundedCase(original));
    for (let channel = 0; channel < channels; channel++) {
      const actual = texels[i * 4 + channel]!;
      const wanted = expected[channel]!;
      if (!Number.isFinite(actual) || !Number.isFinite(wanted)) {
        measured.notFinite++;
        continue;
      }
      const error = Math.abs(actual - wanted);
      const use = error / (relative * Math.abs(wanted) + ABSOLUTE);
      if (use > measured.worstUse) measured.worstUse = use;
      measured.worstRelative = Math.max(measured.worstRelative, error / Math.max(Math.abs(wanted), 1e-6));
      measured.worstAbsolute = Math.max(measured.worstAbsolute, error);
      measured.largest = Math.max(measured.largest, Math.abs(wanted));
    }
  });
  console.info(
    `[microfacet-water gpu] ${name}: worst |gpu - cpu| = ${measured.worstAbsolute.toExponential(2)}, ` +
      `worst relative = ${measured.worstRelative.toExponential(2)}, ` +
      `tolerance use = ${measured.worstUse.toFixed(3)}, largest value ${measured.largest.toPrecision(4)} (${cases.length} cases)`,
  );
  return measured;
}

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  it(name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU maths tests of this file were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

// --- (a) worked values -----------------------------------------------------------------------------

const defaults: MicrofacetWaterOptions = { ...MICROFACET_WATER_DEFAULTS };
const lightOf = (sunDirection: Vec3, sunLight: Vec3 = [1, 1, 1], reflection = 0.2, ambient = 0.1) => ({
  sunDirection,
  sunLight,
  skyReflection: [reflection, reflection, reflection] as Vec3,
  skyAmbient: [ambient, ambient, ambient] as Vec3,
});
const UP: Vec3 = [0, 1, 0];
const make = (c: Partial<ProbeCase> & Pick<ProbeCase, 'normal' | 'view'>): ProbeCase => ({
  shading: defaults,
  light: lightOf(UP),
  height: 0,
  foam: 0,
  ...c,
});

interface Worked {
  name: string;
  input: ProbeCase;
  mode: number;
  /** The hand-computed value from the contract; compared with the given relative and absolute tolerance. */
  expected: number[];
  relative: number;
  absolute: number;
}

const waterInput = {
  normal: [0.6, 0.8, 0] as Vec3,
  view: [0.96, 0.28, 0] as Vec3,
  light: lightOf([-0.96, 0.28, 0]),
  height: 1,
};

const worked: Worked[] = [
  { name: 'Fresnel looking down', input: make({ normal: UP, view: UP }), mode: MODE_FRESNEL, expected: [0.02], relative: 1e-4, absolute: 1e-6 },
  {
    name: 'Fresnel at nv = 0.5',
    input: make({ normal: UP, view: [Math.sqrt(0.75), 0.5, 0] }),
    mode: MODE_FRESNEL,
    expected: [0.050625],
    relative: 1e-4,
    absolute: 1e-6,
  },
  { name: 'Fresnel at grazing', input: make({ normal: UP, view: [1, 0, 0] }), mode: MODE_FRESNEL, expected: [1], relative: 1e-5, absolute: 1e-6 },
  {
    name: 'specular, N = V = L, roughness 0.12',
    input: make({ normal: UP, view: UP, shading: { ...defaults, roughness: 0.12 } }),
    mode: MODE_SUN_SPECULAR,
    expected: [7.675, 7.675, 7.675],
    relative: 1e-3,
    absolute: 1e-6,
  },
  {
    name: 'specular, mirror at 37 degrees, roughness 0.12',
    input: make({ normal: UP, view: [0.6, 0.8, 0], light: lightOf([-0.6, 0.8, 0]), shading: { ...defaults, roughness: 0.12 } }),
    mode: MODE_SUN_SPECULAR,
    expected: [9.744, 9.744, 9.744],
    relative: 1e-3,
    absolute: 1e-6,
  },
  {
    // H = N, so D = 1 / (pi a^2) with a = 0.0064: the narrowest lobe the uniform accepts.
    name: 'specular, mirror at 37 degrees, roughness 0.08 (the smallest allowed)',
    input: make({ normal: UP, view: [0.6, 0.8, 0], light: lightOf([-0.6, 0.8, 0]), shading: { ...defaults, roughness: 0.08 } }),
    mode: MODE_SUN_SPECULAR,
    expected: [49.3312, 49.3312, 49.3312],
    relative: 2e-3,
    absolute: 1e-6,
  },
  {
    // V = L = (0.6, 0.8, 0), H = V, vh = 1: F(vh) = 0.02; F(nv) = 0.0203136 would give 0.0016164.
    // Roughness 1: D = 1 / pi, Vis = 0.5 / (0.8 + 0.8) = 0.3125, nl = 0.8.
    name: 'specular, V = L, roughness 1: F is taken at vh, not at nv',
    input: make({ normal: UP, view: [0.6, 0.8, 0], light: lightOf([0.6, 0.8, 0]), shading: { ...defaults, roughness: 1 } }),
    mode: MODE_SUN_SPECULAR,
    expected: [0.00159155, 0.00159155, 0.00159155],
    relative: 1e-3,
    absolute: 1e-8,
  },
  {
    name: 'reflect over up',
    input: make({ normal: UP, view: [0.6, 0.8, 0] }),
    mode: MODE_REFLECT,
    expected: [-0.6, 0.8, 0],
    relative: 1e-5,
    absolute: 1e-6,
  },
  {
    name: 'reflect, horizon clamp',
    input: make({ normal: [-0.6, 0.8, 0], view: [0.8, 0.6, 0] }),
    mode: MODE_REFLECT,
    expected: [-0.99969, 0.02499, 0],
    relative: 1e-4,
    absolute: 1e-6,
  },
  {
    name: 'whole water',
    input: make({ ...waterInput }),
    mode: MODE_WATER,
    expected: [0.00536, 0.009251, 0.019304],
    relative: 0,
    absolute: 2e-6,
  },
  {
    name: 'whole colour with foam 0.5',
    input: make({ ...waterInput, foam: 0.5 }),
    mode: MODE_COLOR,
    expected: [0.04518, 0.047126, 0.052152],
    relative: 0,
    absolute: 2e-6,
  },
  {
    name: 'colour with foam 0 is the water',
    input: make({ ...waterInput, foam: 0 }),
    mode: MODE_COLOR,
    expected: [0.00536, 0.009251, 0.019304],
    relative: 0,
    absolute: 2e-6,
  },
  {
    name: 'colour with foam 1 is lit foam',
    input: make({ ...waterInput, foam: 1 }),
    mode: MODE_COLOR,
    expected: [0.085, 0.085, 0.085],
    relative: 0,
    absolute: 2e-6,
  },
  {
    // The sun on the normal (nl = 1): lit foam is 0.85 * (0.1 + 1 / pi); the water does not show.
    name: 'colour with foam 1 and the sun overhead: 0.85 (skyAmbient + sunLight / pi)',
    input: make({ normal: UP, view: UP, foam: 1 }),
    mode: MODE_COLOR,
    expected: [0.355563, 0.355563, 0.355563],
    relative: 0,
    absolute: 2e-6,
  },
  {
    // N = V = L = up, roughness 0.2: specular = 198.944 * 0.25 * 0.02 = 0.994718; reflected sky
    // 0.02 * 0.2 = 0.004; body 0.98 * scatterColor * (0.1 + 1 / pi); no crest (V . -L = -1).
    name: 'whole water with the sun overhead (nl = 1)',
    input: make({ normal: UP, view: UP, height: 1 }),
    mode: MODE_WATER,
    expected: [1.000358, 1.005277, 1.017986],
    relative: 1e-3,
    absolute: 1e-6,
  },
];

/**
 * The whole-water input again with options that the defaults hide: the defaults have
 * `crestStrength == crestHeight` and a grey foam, so a swapped pair or a swapped channel would pass
 * the worked values. Foam outside 0..1 must be saturated. Compared with the twin only.
 */
const variants: ProbeCase[] = [
  make({ ...waterInput, shading: { ...defaults, crestStrength: 3, crestHeight: 1 } }),
  make({ ...waterInput, height: 0.4, shading: { ...defaults, crestStrength: 0.5, crestHeight: 3 } }),
  make({ ...waterInput, foam: 0.6, shading: { ...defaults, foamColor: [0.9, 0.5, 0.2], f0: 0.05, roughness: 0.3 } }),
  // The specular of the variants above is 0 (nl = 0); this one is in the lobe, with a per-channel sun.
  make({
    normal: UP,
    view: [0.6, 0.8, 0],
    height: 0.8,
    light: lightOf([-0.6, 0.8, 0], [1, 0.5, 2]),
    shading: { ...defaults, roughness: 0.3, f0: 0.05 },
  }),
  make({ ...waterInput, foam: 7 }),
  make({ ...waterInput, foam: -2 }),
  make({ ...waterInput, shading: { ...defaults, scatterColor: [0.3, 0.1, 0.02] }, light: { ...waterInput.light, skyReflection: [0.9, 0.3, 0.1] } }),
];

describe('microfacet-water.wgsl against its CPU twin', () => {
  describe('(a) the worked values of the contract', () => {
    for (const w of worked) {
      gpuTest(`${w.name}: the hand-computed value`, async (g) => {
        const texels = await runProbe(g, [w.input], w.mode);
        w.expected.forEach((value, channel) => {
          const actual = texels[channel]!;
          expect(
            Math.abs(actual - value),
            `${w.name}, channel ${channel}: gpu ${actual} against ${value}`,
          ).toBeLessThanOrEqual(w.relative * Math.abs(value) + w.absolute);
        });
      });
    }

    gpuTest('every function agrees with its CPU twin at the worked values', async (g) => {
      const inputs = worked.map((w) => w.input);
      for (const { name, mode, channels } of MODES) {
        const m = await compare(g, `(a) ${name}`, mode, channels, inputs, TOLERANCE);
        expect(m.notFinite).toBe(0);
        expect(m.worstUse, `${name} at the worked values`).toBeLessThanOrEqual(1);
        expect(m.largest).toBeGreaterThan(0);
      }
    });
  });

  describe('(a2) options the defaults hide', () => {
    for (const { name, mode, channels } of MODES) {
      gpuTest(`${name} agrees at the variants`, async (g) => {
        const m = await compare(g, `(a2) ${name}`, mode, channels, variants, TOLERANCE);
        expect(m.notFinite).toBe(0);
        expect(m.largest).toBeGreaterThan(0);
        expect(m.worstUse).toBeLessThanOrEqual(1);
      });
    }

    gpuTest('foam outside 0..1 is saturated: 7 gives lit foam, -2 gives the water', async (g) => {
      const [high, low] = [variants[4]!, variants[5]!];
      const colours = await runProbe(g, [high, low, make({ ...waterInput, foam: 1 }), make({ ...waterInput, foam: 0 })], MODE_COLOR);
      expect(Array.from(colours.subarray(0, 3))).toEqual(Array.from(colours.subarray(8, 11)));
      expect(Array.from(colours.subarray(4, 7))).toEqual(Array.from(colours.subarray(12, 15)));
    });

    gpuTest('a wave seen from behind (dot(N, V) < 0) has F = 0.9995, not 1: the 1e-4 clamp of nv', async (g) => {
      // No sky reflection, a white body lit by an ambient of 1 and no sun: the water is exactly 1 - F.
      const behind = make({
        normal: [0.6, 0.8, 0],
        view: [-0.8, 0.6, 0],
        shading: { ...defaults, scatterColor: [1, 1, 1], crestStrength: 0 },
        light: { sunDirection: UP, sunLight: [0, 0, 0], skyReflection: [0, 0, 0], skyAmbient: [1, 1, 1] },
      });
      const texels = await runProbe(g, [behind], MODE_WATER);
      const expected = 1 - microfacetWaterFresnelCpu(1e-4, 0.02);
      expect(expected).toBeGreaterThan(4e-4);
      expect(Math.abs(texels[0]! - expected)).toBeLessThanOrEqual(1e-3 * expected + 1e-6);
    });
  });

  describe('(b) 200 pseudo-random inputs', () => {
    const cases = randomCases(200, 20261202);
    for (const { name, mode, channels } of MODES) {
      gpuTest(`${name} agrees within 1e-3 relative`, async (g) => {
        const m = await compare(g, `(b) ${name}`, mode, channels, cases, TOLERANCE);
        expect(m.notFinite).toBe(0);
        expect(m.largest, 'a comparison of zeros proves nothing').toBeGreaterThan(0);
        expect(m.worstUse).toBeLessThanOrEqual(1);
      });
    }

    gpuTest('the random inputs exercise the sun specular, the crest and the foam', async (g) => {
      const colour = await runProbe(g, cases, MODE_COLOR);
      const water = await runProbe(g, cases, MODE_WATER);
      const specular = await runProbe(g, cases, MODE_SUN_SPECULAR);
      let specularCases = 0;
      let foamCases = 0;
      let crestCases = 0;
      cases.forEach((c, i) => {
        if (specular[i * 4]! > 1e-3) specularCases++;
        if (c.foam > 0.1) foamCases++;
        const dotVL = -(c.view[0] * c.light.sunDirection[0] + c.view[1] * c.light.sunDirection[1] + c.view[2] * c.light.sunDirection[2]);
        if (c.height > 0 && dotVL > 0.3) crestCases++;
        expect(Number.isFinite(colour[i * 4]! + water[i * 4]!)).toBe(true);
      });
      expect(specularCases).toBeGreaterThan(5);
      expect(foamCases).toBeGreaterThan(100);
      expect(crestCases).toBeGreaterThan(10);
    });
  });

  describe('(c) 50 inputs inside the specular lobe', () => {
    const cases = lobeCases(50, 777);
    for (const { name, mode, channels } of MODES) {
      gpuTest(`${name} agrees within 1e-2 relative`, async (g) => {
        const m = await compare(g, `(c) ${name}`, mode, channels, cases, LOBE_TOLERANCE);
        expect(m.notFinite).toBe(0);
        expect(m.largest).toBeGreaterThan(0);
        expect(m.worstUse).toBeLessThanOrEqual(1);
      });
    }

    gpuTest('the specular in the lobe is large: the lobe inputs are not vacuous', async (g) => {
      const specular = await runProbe(g, cases, MODE_SUN_SPECULAR);
      let large = 0;
      cases.forEach((_, i) => {
        if (Math.max(specular[i * 4]!, specular[i * 4 + 1]!, specular[i * 4 + 2]!) > 0.01) large++;
      });
      console.info(`[microfacet-water gpu] lobe cases with a specular above 0.01: ${large} of ${cases.length}`);
      expect(large).toBeGreaterThan(40);
    });
  });

  describe('(d) degenerate inputs', () => {
    const base = { shading: defaults, height: 1.5, foam: 0.3 };
    const degenerate: [string, ProbeCase][] = [
      ['V = -L', { ...base, normal: UP, view: [0.6, 0.8, 0], light: lightOf([-0.6, -0.8, 0]) }],
      ['V = -L at a grazing view', { ...base, normal: UP, view: [0, 0.2, 0.9797958971], light: lightOf([0, -0.2, -0.9797958971]) }],
      // dot(N, V) = -0.352 in both, and dot(N, L) > 0 (0.8 and 1) so the specular is computed, not zeroed.
      ['dot(N, V) < 0', { ...base, normal: [0.6, 0.8, 0], view: [-0.96, 0.28, 0], light: lightOf([0, 1, 0]) }],
      ['dot(N, V) < 0 with the sun on the normal', { ...base, normal: [0.6, 0.8, 0], view: [-0.96, 0.28, 0], light: lightOf([0.6, 0.8, 0]) }],
      ['sunDirection.y < 0', { ...base, normal: UP, view: [0.6, 0.8, 0], light: lightOf([0.3, -0.9539392014, 0]) }],
      ['sunLight = 0', { ...base, normal: UP, view: [0.6, 0.8, 0], light: lightOf([-0.6, 0.8, 0], [0, 0, 0]) }],
      ['sunLight = 0 and V = -L', { ...base, normal: UP, view: [0.6, 0.8, 0], light: lightOf([-0.6, -0.8, 0], [0, 0, 0]) }],
      ['N = V = L', { ...base, normal: UP, view: UP, light: lightOf(UP) }],
      // V + L = 0 with the sun above the surface (a wave seen from behind): only the V + L guard gives 0.
      ['V = -L with dot(N, L) > 0', { ...base, normal: UP, view: [0.6, -0.8, 0], light: lightOf([-0.6, 0.8, 0]) }],
    ];
    const inputs = degenerate.map(([, input]) => input);

    for (const { name, mode, channels } of MODES) {
      gpuTest(`${name} is finite and equal to its twin`, async (g) => {
        const texels = await runProbe(g, inputs, mode);
        degenerate.forEach(([label, input], i) => {
          const expected = cpu(mode, roundedCase(input));
          for (let channel = 0; channel < channels; channel++) {
            const actual = texels[i * 4 + channel]!;
            const value = expected[channel]!;
            expect(Number.isFinite(actual), `${name}, ${label}, channel ${channel}: ${actual}`).toBe(true);
            expect(
              Math.abs(actual - value),
              `${name}, ${label}, channel ${channel}: gpu ${actual} against ${value}`,
            ).toBeLessThanOrEqual(TOLERANCE * Math.abs(value) + ABSOLUTE);
          }
        });
      });
    }

    gpuTest('the specular is exactly 0 for V = -L, sunDirection.y < 0 and sunLight = 0', async (g) => {
      const texels = await runProbe(g, inputs, MODE_SUN_SPECULAR);
      for (const index of [0, 1, 4, 5, 6, 8]) {
        expect([texels[index * 4], texels[index * 4 + 1], texels[index * 4 + 2]], degenerate[index]![0]).toEqual([0, 0, 0]);
      }
      // A wave seen from behind with the sun above its surface still gets a (small) specular.
      for (const index of [2, 3]) {
        expect(texels[index * 4]!, degenerate[index]![0]).toBeGreaterThan(0);
      }
    });

    // The lifted reflection is normalize((x, 0.02, z)): y = 0.02 / sqrt(x^2 + z^2 + 0.0004), which is
    // 0.019996 at the lowest, not 0.02. The bound has room for that and for f32 rounding.
    gpuTest('the reflection never points below the horizon: y is 0.02 up to the renormalisation (>= 0.0199)', async (g) => {
      const texels = await runProbe(g, inputs, MODE_REFLECT);
      degenerate.forEach(([label], i) => {
        expect(texels[i * 4 + 1]!, label).toBeGreaterThanOrEqual(0.0199);
      });
      const random = [...randomCases(200, 5), ...randomCases(200, 20261202)];
      const reflected = await runProbe(g, random, MODE_REFLECT);
      random.forEach((_, i) => {
        expect(reflected[i * 4 + 1]!).toBeGreaterThanOrEqual(0.0199);
      });
    });
  });
});

// --- microfacetWaterFilteredRoughness ---------------------------------------------------------------------

/** Runs `roughness-probe.wgsl` on up to 100 `[roughness, lostVariance]` pairs. */
async function runRoughness(g: NodeGpu, pairs: readonly (readonly [number, number])[]): Promise<Float32Array> {
  const output = target(g, { size: [100, 1], format: 'rgba32float' });
  const probe = effect(g, roughnessProbeShader, { label: 'microfacet-water-roughness-probe' });
  try {
    const padded = Array.from({ length: 100 }, (_, i) => pairs[i] ?? pairs[0]!);
    probe.set({ batch: { inputs: padded.map(([roughness, lostVariance]) => [roughness, lostVariance, 0, 0]) } });
    frame(g, (current) => current.pass(output, probe));
    return await output.color.readFloats({ mipLevel: 0, region: 'all' });
  } finally {
    probe.dispose();
  }
}

describe('microfacetWaterFilteredRoughness against its CPU twin', () => {
  // The worked values of the contract, the limits, then pseudo-random pairs: 100 in all.
  const fixed: [number, number][] = [
    [0.2, 0],
    [0.2, 0.01],
    [0.2, 0.6],
    [0.2, -0.01],
    [0.08, 0.0241],
    [0.08, 0],
    [1, 0],
    [1, 0.3],
    [1.2, 0],
    [1.2, 0.3],
    [0.5, -3],
    [0.08, 1e-6],
    [0.9, 0.04],
  ];
  const random = createRandom(20261203);
  const pairs: [number, number][] = [...fixed];
  while (pairs.length < 100) pairs.push([0.08 + 0.92 * random(), -0.02 + 0.12 * random() ** 2]);

  gpuTest('the worked values of the contract, from the shader', async (g) => {
    const texels = await runRoughness(g, pairs);
    const hand: [number, number][] = [[0, 0.2], [1, 0.38337], [2, 1], [3, 0.2], [4, 0.46866]];
    for (const [index, value] of hand) {
      expect(Math.abs(texels[index * 4]! - value), `${pairs[index]!.join(', ')}: gpu ${texels[index * 4]} against ${value}`).toBeLessThan(1e-4 * value);
    }
  });

  gpuTest('equals the CPU twin at 100 inputs, a worst error within 1e-5 relative', async (g) => {
    const texels = await runRoughness(g, pairs);
    let worst = 0;
    let largest = 0;
    pairs.forEach(([roughness, lostVariance], i) => {
      const wanted = microfacetWaterFilteredRoughnessCpu(Math.fround(roughness), Math.fround(lostVariance));
      const actual = texels[i * 4]!;
      expect(Number.isFinite(actual), `${roughness}, ${lostVariance}`).toBe(true);
      worst = Math.max(worst, Math.abs(actual - wanted) / wanted);
      largest = Math.max(largest, wanted);
      expect(Math.abs(actual - wanted), `${roughness}, ${lostVariance}: gpu ${actual} against ${wanted}`).toBeLessThanOrEqual(1e-5 * wanted);
    });
    console.info(`[microfacet-water gpu] microfacetWaterFilteredRoughness: worst relative |gpu - cpu| ${worst.toExponential(2)} over ${pairs.length} inputs (tolerance 1e-5), largest ${largest.toFixed(3)}`);
    expect(largest).toBeGreaterThan(1);
  });

  gpuTest('is never below roughness, and at most 1 unless roughness is above 1, which comes back unchanged', async (g) => {
    const texels = await runRoughness(g, pairs);
    pairs.forEach(([roughness, lostVariance], i) => {
      const actual = texels[i * 4]!;
      const r = Math.fround(roughness);
      expect(actual, `${roughness}, ${lostVariance}`).toBeGreaterThanOrEqual(r * (1 - 1e-6));
      if (r <= 1) expect(actual, `${roughness}, ${lostVariance}`).toBeLessThanOrEqual(1);
      else expect(actual, `${roughness}, ${lostVariance}`).toBeLessThanOrEqual(r);
    });
    expect(texels[8 * 4]).toBeCloseTo(1.2, 6);
    expect(texels[9 * 4]).toBeCloseTo(1.2, 6);
  });
});
