/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `ggx-vndf-sampling.wgsl` on
 * many cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec2, Vec3 } from './ggx-vndf-sampling';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

const BATCH = 64;

export const MODE_SAMPLE_NORMAL = 0;
export const MODE_MASKING = 1;
export const MODE_NORMAL_PDF = 2;
export const MODE_SAMPLE_REFLECTION = 3;
export const MODE_REFLECTION_PDF = 4;

/** `other` is the normal (mode 2) or the light (mode 4). */
export interface ProbeCase {
  view: Vec3;
  other: Vec3;
  alpha: Vec2;
  u: Vec2;
}

/** The case as the shader sees it: every number rounded to `f32`. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  return {
    view: [r(c.view[0]), r(c.view[1]), r(c.view[2])],
    other: [r(c.other[0]), r(c.other[1]), r(c.other[2])],
    alpha: [r(c.alpha[0]), r(c.alpha[1])],
    u: [r(c.u[0]), r(c.u[1])],
  };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number): Promise<Vec3[]> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'ggx-vndf-sampling-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({
        batch: { cases: padded.map((c) => ({ view: [...c.view, 0], other: [...c.other, 0], alpha: c.alpha, u: c.u })) },
        probe: { mode },
      });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
