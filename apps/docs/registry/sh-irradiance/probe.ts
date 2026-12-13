/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `sh-irradiance.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import { shL2Uniform, type ShCoefficients, type Vec3 } from './sh-irradiance';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_BASIS_0 = 0;
export const MODE_BASIS_1 = 1;
export const MODE_BASIS_2 = 2;
export const MODE_IRRADIANCE = 3;
export const MODE_RADIANCE = 4;
export const MODE_EQUIRECT_DIRECTION = 5;
export const MODE_EQUIRECT_UV = 6;
export const MODE_SOLID_ANGLE = 7;

export interface ProbeCase {
  direction: Vec3;
  uv: [number, number];
  row: number;
  size: [number, number];
}

export const DEFAULT_CASE: ProbeCase = { direction: [0, 0, 1], uv: [0.5, 0.5], row: 0, size: [64, 32] };

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  return { direction: [r(c.direction[0]), r(c.direction[1]), r(c.direction[2])], uv: [r(c.uv[0]), r(c.uv[1])], row: c.row, size: c.size };
}

/** Coefficients as the shader sees them (f32). */
export function roundedCoefficients(c: ShCoefficients): ShCoefficients {
  return c.map(([r, g, b]): Vec3 => [Math.fround(r), Math.fround(g), Math.fround(b)]);
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/** Evaluates `mode` on every case with the coefficients `sh`; returns xyz of each texel. */
export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number, sh: ShCoefficients): Promise<Vec3[]> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'sh-irradiance-probe' });
  const result: Vec3[] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded }, probe: { mode }, sh: shL2Uniform(sh) });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
