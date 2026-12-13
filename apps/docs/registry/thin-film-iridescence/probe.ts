/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one function of `thin-film-iridescence.wgsl` on many
 * cases at once and returns three floats per case. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Vec3 } from './thin-film-iridescence';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

/** Cases per draw: the length of `Batch.cases` in `sample-probe.wgsl`. */
const BATCH = 64;

export const MODE_REFLECTANCE = 0;
export const MODE_FRESNEL = 1;
export const MODE_COLOR_MATCHING = 2;
export const MODE_XYZ_TO_RGB = 3;
export const MODE_BASE_INDEX = 4;
export const MODE_COMPLEX_SQRT = 5;
export const MODE_COMPLEX_DIV = 6;

export interface ProbeCase {
  etaBase: Vec3;
  wavelength: number;
  kappaBase: Vec3;
  cosTheta: number;
  thickness: number;
  etaFilm: number;
  _pad0: number;
  _pad1: number;
}

export const DEFAULT_CASE: ProbeCase = { etaBase: [1.5, 1.5, 1.5], wavelength: 550, kappaBase: [0, 0, 0], cosTheta: 1, thickness: 300, etaFilm: 1.33, _pad0: 0, _pad1: 0 };

/** The case as the shader sees it: every float rounded to `f32`, so the CPU twin gets the same inputs. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  const v = (x: Vec3): Vec3 => [r(x[0]), r(x[1]), r(x[2])];
  return { ...c, etaBase: v(c.etaBase), kappaBase: v(c.kappaBase), wavelength: r(c.wavelength), cosTheta: r(c.cosTheta), thickness: r(c.thickness), etaFilm: r(c.etaFilm) };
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
  const pass = effect(gpu, probeShader, { label: 'thin-film-iridescence-probe' });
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
