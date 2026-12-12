/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `multiscatter-energy-compensation.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec2, Vec3 } from './multiscatter-energy-compensation';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_SINGLE_ALBEDO = 0;
export const MODE_FRESNEL_AVERAGE = 1;
export const MODE_LOBE = 2;
export const MODE_FRESNEL = 3;
export const MODE_COMPENSATION = 4;
export const MODE_AVERAGE_ALBEDO = 5;
export const MODE_AVERAGE_ALBEDO_AT = 6;

/** The table every probe draw binds (a ramp with a bump, so interpolation errors show). */
export const PROBE_TABLE = Array.from({ length: 32 }, (_, i) => Math.fround(0.3 + 0.02 * i + 0.1 * Math.sin(i)));

export interface ProbeCase {
  f0: Vec3;
  eOut: number;
  dfg: Vec2;
  eIn: number;
  eAvg: number;
  roughness: number;
  steps: number;
  sampleCount: number;
  _pad: number;
}

export const DEFAULT_CASE: ProbeCase = { f0: [1, 1, 1], eOut: 0.5, dfg: [0.8, 0.05], eIn: 0.5, eAvg: 0.6, roughness: 0.5, steps: 8, sampleCount: 32, _pad: 0 };

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  return { ...c, f0: [r(c.f0[0]), r(c.f0[1]), r(c.f0[2])], eOut: r(c.eOut), dfg: [r(c.dfg[0]), r(c.dfg[1])], eIn: r(c.eIn), eAvg: r(c.eAvg), roughness: r(c.roughness) };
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
  const pass = effect(gpu, probeShader, { label: 'multiscatter-energy-compensation-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded }, probe: { mode }, table: { values: Array.from({ length: 8 }, (_, i) => PROBE_TABLE.slice(i * 4, i * 4 + 4)) } });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
