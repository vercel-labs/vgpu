/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `ggx-microfacet-brdf.wgsl` on
 * many cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec2, Vec3 } from './ggx-microfacet-brdf';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_DISTRIBUTION = 0;
export const MODE_VISIBILITY = 1;
export const MODE_SMITH_G1 = 2;
export const MODE_FRESNEL = 3;
export const MODE_FRESNEL_RGB = 4;
export const MODE_BURLEY = 5;
export const MODE_SPECULAR = 6;
export const MODE_ANISOTROPIC_DISTRIBUTION = 7;
export const MODE_ANISOTROPIC_VISIBILITY = 8;
export const MODE_ALPHA = 9;
export const MODE_ANISOTROPIC_SPECULAR = 10;

/** Every argument any function takes; each mode reads the ones it needs (see `sample-probe.wgsl`). */
export interface ProbeCase {
  normal: Vec3;
  view: Vec3;
  light: Vec3;
  f0: Vec3;
  alpha: number;
  alpha2: Vec2;
  roughness: number;
  nv: number;
  nl: number;
  lh: number;
  cosTheta: number;
}

export const DEFAULT_CASE: ProbeCase = {
  normal: [0, 0, 1],
  view: [0, 0, 1],
  light: [0, 0, 1],
  f0: [0.04, 0.04, 0.04],
  alpha: 0.25,
  alpha2: [0.25, 0.25],
  roughness: 0.5,
  nv: 1,
  nl: 1,
  lh: 1,
  cosTheta: 1,
};

/** The case as the shader sees it: every number rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  const v3 = (v: Vec3): Vec3 => [r(v[0]), r(v[1]), r(v[2])];
  return {
    normal: v3(c.normal),
    view: v3(c.view),
    light: v3(c.light),
    f0: v3(c.f0),
    alpha: r(c.alpha),
    alpha2: [r(c.alpha2[0]), r(c.alpha2[1])],
    roughness: r(c.roughness),
    nv: r(c.nv),
    nl: r(c.nl),
    lh: r(c.lh),
    cosTheta: r(c.cosTheta),
  };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/** Evaluates `mode` on every case; returns xyz of each texel. */
export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number): Promise<Vec3[]> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'ggx-microfacet-brdf-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded }, probe: { mode } });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
