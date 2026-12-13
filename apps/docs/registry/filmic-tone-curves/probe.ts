/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one WGSL function on many cases at once and
 * returns four floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import { FILMIC_TONE_CURVES_HABLE_DEFAULTS, type FilmicToneCurvesHableOptions, type Vec3 } from './filmic-tone-curves';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
export const BATCH = 64;

export const MODE = {
  reinhard: 0,
  reinhardExtended: 1,
  reinhardExtendedLuminance: 2,
  reinhardExtendedInverse: 3,
  hablePartial: 4,
  hable: 5,
  hableInverse: 6,
  pbrNeutral: 7,
  pbrNeutralInverse: 8,
  luminance: 9,
  members: 10,
  hableDefaultConstant: 11,
} as const;

export interface ProbeCase {
  color: Vec3;
  white: number;
  curve: FilmicToneCurvesHableOptions;
}

const round = (v: Vec3): Vec3 => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];

/** The case as the shader sees it: every number rounded to f32, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const curve = Object.fromEntries(Object.entries(c.curve).map(([key, value]) => [key, Math.fround(value)])) as unknown as FilmicToneCurvesHableOptions;
  return { color: round(c.color), white: Math.fround(c.white), curve };
}

export function probeCase(color: Vec3, white = 4, curve: FilmicToneCurvesHableOptions = FILMIC_TONE_CURVES_HABLE_DEFAULTS): ProbeCase {
  return { color, white, curve };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/** Evaluates `mode` on every case; four floats per case, the texel the shader wrote. */
export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number): Promise<Float32Array> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'filmic-tone-curves-probe' });
  const result = new Float32Array(cases.length * 4);
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      // Pad the last batch with its first case; the padding is not read back.
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded.map((c) => ({ color: c.color, white: c.white, curve: { ...c.curve } })) }, probe: { mode } });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      result.set(floats.subarray(0, slice.length * 4), start * 4);
    }
  } finally {
    pass.dispose();
  }
  return result;
}

/** A deterministic pseudo-random sequence in 0..1 (mulberry32). */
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
