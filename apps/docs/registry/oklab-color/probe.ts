/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `oklab-color.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec3 } from './oklab-color';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_CBRT = 0;
export const MODE_FROM_LINEAR_SRGB = 1;
export const MODE_TO_LINEAR_SRGB = 2;
export const MODE_OKLCH_FROM_OKLAB = 3;
export const MODE_OKLAB_FROM_OKLCH = 4;
export const MODE_MIX = 5;
export const MODE_LINEAR_FROM_SRGB = 6;
export const MODE_SRGB_FROM_LINEAR = 7;

/** The arguments of one call: `first` (and `second`, `t` for the mix). */
export interface ProbeCase {
  first: Vec3;
  second?: Vec3;
  t?: number;
}

/** The case as the shader sees it: every number rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): Required<ProbeCase> {
  const round = (v: Vec3): Vec3 => [Math.fround(v[0]), Math.fround(v[1]), Math.fround(v[2])];
  return { first: round(c.first), second: round(c.second ?? [0, 0, 0]), t: Math.fround(c.t ?? 0) };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/** Evaluates `mode` on every case; returns xyz of each texel, three floats per case. */
export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number): Promise<Vec3[]> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'oklab-color-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      // Pad the last batch with its first case; the padding is not read back.
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({
        batch: {
          cases: padded.map((c) => ({ first: [...c.first, c.t ?? 0], second: [...(c.second ?? [0, 0, 0]), 0] })),
        },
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
