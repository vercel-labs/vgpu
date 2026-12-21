/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `charlie-sheen.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec3 } from './charlie-sheen';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_DISTRIBUTION = 0;
export const MODE_VISIBILITY = 1;
export const MODE_SHEEN = 2;
export const MODE_TABLE_UV = 3;
export const MODE_BASE_SCALE = 4;

export interface ProbeCase {
  sheenColor: Vec3;
  nh: number;
  nv: number;
  nl: number;
  alpha: number;
  lambdaView: number;
  lambdaLight: number;
  albedo: number;
  _pad0: number;
  _pad1: number;
}

export const DEFAULT_CASE: ProbeCase = { sheenColor: [1, 1, 1], nh: 0.5, nv: 0.5, nl: 0.5, alpha: 0.5, lambdaView: 1, lambdaLight: 1, albedo: 0.3, _pad0: 0, _pad1: 0 };

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  return { ...c, sheenColor: [r(c.sheenColor[0]), r(c.sheenColor[1]), r(c.sheenColor[2])], nh: r(c.nh), nv: r(c.nv), nl: r(c.nl), alpha: r(c.alpha), lambdaView: r(c.lambdaView), lambdaLight: r(c.lambdaLight), albedo: r(c.albedo) };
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
  const pass = effect(gpu, probeShader, { label: 'charlie-sheen-probe' });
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
