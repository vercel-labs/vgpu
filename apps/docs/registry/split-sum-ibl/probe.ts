/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `split-sum-ibl.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec2, Vec3 } from './split-sum-ibl';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_DFG = 0;
export const MODE_HAMMERSLEY = 1;
export const MODE_SPECULAR = 2;
export const MODE_LEVEL = 3;
export const MODE_SAMPLE_LEVEL = 4;
export const MODE_FRAME = 5;
export const MODE_DFG_UV = 6;
export const MODE_TEXEL_SOLID_ANGLE = 7;

export interface ProbeCase {
  prefiltered: Vec3;
  nv: number;
  f0: Vec3;
  roughness: number;
  normal: Vec3;
  pdf: number;
  dfg: Vec2;
  sampleCount: number;
  levels: number;
  index: number;
  texels: number;
  _pad0: number;
  _pad1: number;
}

export const DEFAULT_CASE: ProbeCase = {
  prefiltered: [1, 1, 1],
  nv: 1,
  f0: [0.04, 0.04, 0.04],
  roughness: 0.5,
  normal: [0, 1, 0],
  pdf: 1,
  dfg: [1, 0],
  sampleCount: 64,
  levels: 6,
  index: 0,
  texels: 32768,
  _pad0: 0,
  _pad1: 0,
};

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  const v3 = (v: Vec3): Vec3 => [r(v[0]), r(v[1]), r(v[2])];
  return { ...c, prefiltered: v3(c.prefiltered), f0: v3(c.f0), normal: v3(c.normal), nv: r(c.nv), roughness: r(c.roughness), pdf: r(c.pdf), dfg: [r(c.dfg[0]), r(c.dfg[1])], texels: r(c.texels) };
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
  const pass = effect(gpu, probeShader, { label: 'split-sum-ibl-probe' });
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
