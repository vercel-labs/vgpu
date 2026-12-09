/**
 * Runs `sample-probe.wgsl` for the tests: evaluates one WGSL function on many cases at once and
 * returns the results, plus the pseudo-random case generators of the GPU test. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import {
  microfacetWaterUniform,
  type MicrofacetWaterLight,
  type MicrofacetWaterOptions,
  type MicrofacetWaterValue,
} from './microfacet-water';
import probeShader from './sample-probe.wgsl';

type Vec3 = [number, number, number];

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
export const BATCH = 64;

export const MODE_FRESNEL = 0;
export const MODE_REFLECT = 1;
export const MODE_SUN_SPECULAR = 2;
export const MODE_WATER = 3;
export const MODE_COLOR = 4;
export const MODE_MEMBERS = 5;

export interface ProbeCase {
  shading: MicrofacetWaterOptions;
  light: MicrofacetWaterLight;
  normal: Vec3;
  view: Vec3;
  height: number;
  foam: number;
}

const round = (v: Vec3): Vec3 => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];

/** The case as the shader sees it: every number rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  return {
    shading: {
      scatterColor: round(c.shading.scatterColor),
      roughness: Math.fround(c.shading.roughness),
      foamColor: round(c.shading.foamColor),
      f0: Math.fround(c.shading.f0),
      crestStrength: Math.fround(c.shading.crestStrength),
      crestHeight: Math.fround(c.shading.crestHeight),
    },
    light: {
      sunDirection: round(c.light.sunDirection),
      sunLight: round(c.light.sunLight),
      skyReflection: round(c.light.skyReflection),
      skyAmbient: round(c.light.skyAmbient),
    },
    normal: round(c.normal),
    view: round(c.view),
    height: Math.fround(c.height),
    foam: Math.fround(c.foam),
  };
}

function caseValue(c: ProbeCase) {
  return {
    normal: c.normal,
    height: c.height,
    view: c.view,
    foam: c.foam,
    sunDirection: c.light.sunDirection,
    _pad0: 0,
    sunLight: c.light.sunLight,
    _pad1: 0,
    skyReflection: c.light.skyReflection,
    _pad2: 0,
    skyAmbient: c.light.skyAmbient,
    _pad3: 0,
    shading: microfacetWaterUniform(c.shading),
  };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/**
 * Evaluates `mode` on every case and returns four floats per case (the texel the shader wrote).
 * `members` is the `MicrofacetWater` uniform read back by `MODE_MEMBERS`.
 */
export async function runProbe(
  gpu: NodeGpu,
  cases: readonly ProbeCase[],
  mode: number,
  members: MicrofacetWaterValue = microfacetWaterUniform(),
): Promise<Float32Array> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'microfacet-water-probe' });
  const result = new Float32Array(cases.length * 4);
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      // Pad the last batch with its first case; the padding is not read back.
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({
        batch: { cases: padded.map(caseValue) },
        probe: { mode },
        members,
      });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      result.set(floats.subarray(0, slice.length * 4), start * 4);
    }
  } finally {
    pass.dispose();
  }
  return result;
}

// --- Pseudo-random inputs ------------------------------------------------------------------------

/** mulberry32: a small seeded generator, so a failing case can be reproduced. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Unit vector at `angle` radians from `axis`, in direction `azimuth` around it. */
function aroundAxis(axis: Vec3, angle: number, azimuth: number): Vec3 {
  const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normalize(cross(axis, helper));
  const w = cross(axis, u);
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  return [
    c * axis[0] + s * (Math.cos(azimuth) * u[0] + Math.sin(azimuth) * w[0]),
    c * axis[1] + s * (Math.cos(azimuth) * u[1] + Math.sin(azimuth) * w[1]),
    c * axis[2] + s * (Math.cos(azimuth) * u[2] + Math.sin(azimuth) * w[2]),
  ];
}

function randomShading(random: () => number): MicrofacetWaterOptions {
  const between = (low: number, high: number) => low + (high - low) * random();
  return {
    scatterColor: [between(0, 0.1), between(0, 0.1), between(0, 0.2)],
    roughness: between(0.08, 1),
    foamColor: [between(0.5, 1), between(0.5, 1), between(0.5, 1)],
    f0: between(0.01, 0.06),
    crestStrength: between(0, 4),
    crestHeight: between(0.5, 4),
  };
}

function randomLight(random: () => number, sunDirection: Vec3): MicrofacetWaterLight {
  const between = (low: number, high: number) => low + (high - low) * random();
  return {
    sunDirection,
    sunLight: [between(0, 3), between(0, 3), between(0, 3)],
    skyReflection: [between(0, 1.5), between(0, 1.5), between(0, 1.5)],
    skyAmbient: [between(0, 1), between(0, 1), between(0, 1)],
  };
}

/** Normal within 60 degrees of up, view in the upper hemisphere, sun from -10 degrees to the zenith. */
export function randomCases(count: number, seed: number): ProbeCase[] {
  const random = createRandom(seed);
  const between = (low: number, high: number) => low + (high - low) * random();
  const cases: ProbeCase[] = [];
  for (let i = 0; i < count; i++) {
    const normal = aroundAxis([0, 1, 0], between(0, Math.PI / 3), between(0, 2 * Math.PI));
    // Elevation from 0.05 rad above the horizon, any azimuth.
    const view = aroundAxis([0, 1, 0], between(0, Math.PI / 2 - 0.05), between(0, 2 * Math.PI));
    const elevation = between((-10 * Math.PI) / 180, Math.PI / 2);
    const azimuth = between(0, 2 * Math.PI);
    const sunDirection: Vec3 = [
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth),
    ];
    cases.push({
      shading: randomShading(random),
      light: randomLight(random, sunDirection),
      normal,
      view,
      height: between(-3, 6),
      foam: random(),
    });
  }
  return cases;
}

/**
 * Inputs inside the specular lobe: `L = reflect(-V, H)` with `H` within `2 a` radians of `N`
 * (`a = roughness^2`), so `D` is large and the specular is far from zero.
 */
export function lobeCases(count: number, seed: number): ProbeCase[] {
  const random = createRandom(seed);
  const between = (low: number, high: number) => low + (high - low) * random();
  const cases: ProbeCase[] = [];
  while (cases.length < count) {
    const shading = randomShading(random);
    const a = shading.roughness * shading.roughness;
    const normal = aroundAxis([0, 1, 0], between(0, Math.PI / 3), between(0, 2 * Math.PI));
    const view = aroundAxis(normal, between(0, Math.PI / 2 - 0.1), between(0, 2 * Math.PI));
    const h = aroundAxis(normal, between(0, 2 * a), between(0, 2 * Math.PI));
    const vh = dot(view, h);
    const sunDirection: Vec3 = [2 * vh * h[0] - view[0], 2 * vh * h[1] - view[1], 2 * vh * h[2] - view[2]];
    // Skip the rare case where the mirror direction is below the surface (no specular to compare).
    if (dot(normal, sunDirection) < 0.05) continue;
    cases.push({
      shading,
      light: randomLight(random, sunDirection),
      normal,
      view,
      height: between(-1, 4),
      foam: random(),
    });
  }
  return cases;
}
