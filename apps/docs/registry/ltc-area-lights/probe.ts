/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `ltc-area-lights.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec3, Vec4 } from './ltc-area-lights';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl` (16: each case is 208 bytes). */
const BATCH = 16;

export const MODE_TABLE_UV = 0;
export const MODE_INVERSE_MATRIX = 1;
export const MODE_FRAME = 2;
export const MODE_EDGE = 3;
export const MODE_POLYGON = 4;
export const MODE_RECT = 5;
export const MODE_SPECULAR_SCALE = 6;

export interface ProbeCase {
  normal: Vec3;
  roughness: number;
  view: Vec3;
  nv: number;
  position: Vec3;
  count: number;
  a: Vec3;
  twoSided: number;
  b: Vec3;
  _pad: number;
  t1: Vec4;
  t2: Vec4;
  /** Up to 8 points; xyz used. */
  vertices: Vec3[];
}

export const DEFAULT_CASE: ProbeCase = {
  normal: [0, 1, 0],
  roughness: 0.5,
  view: [0, 0.8, 0.6],
  nv: 0.8,
  position: [0, 0, 0],
  count: 4,
  a: [0.3, 0.5, 0.8],
  twoSided: 0,
  b: [0.5, 0.2, 0.6],
  _pad: 0,
  t1: [1, 0, 0, 1],
  t2: [1, 0, 0, 0],
  vertices: [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]],
};

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  const v3 = (v: Vec3): Vec3 => [r(v[0]), r(v[1]), r(v[2])];
  const v4 = (v: Vec4): Vec4 => [r(v[0]), r(v[1]), r(v[2]), r(v[3])];
  return { ...c, normal: v3(c.normal), view: v3(c.view), position: v3(c.position), a: v3(c.a), b: v3(c.b), t1: v4(c.t1), t2: v4(c.t2), roughness: r(c.roughness), nv: r(c.nv), vertices: c.vertices.map(v3) };
}

/** The uniform value of a case: vertices padded to 8 vec4. */
function uniformCase(c: ProbeCase) {
  return { ...c, vertices: Array.from({ length: 8 }, (_, i) => [...(c.vertices[i] ?? [0, 0, 0]), 0]) };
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
  const pass = effect(gpu, probeShader, { label: 'ltc-area-lights-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded.map(uniformCase) }, probe: { mode } });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
