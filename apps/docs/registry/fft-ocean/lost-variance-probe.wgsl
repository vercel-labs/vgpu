// Entry shader of the GPU test of `fftOceanCascadesLostVariance` (gpu.test.ts). Renders a 100 x 1
// rgba32float target: texel i holds the function's result for `batch.variance[i].xyz` and
// `batch.weights[i].xyz` in x.
import { fftOceanCascadesLostVariance } from "./fft-ocean.wgsl";

struct LostVarianceBatch {
  variance: array<vec4f, 100>,
  weights: array<vec4f, 100>,
}

@group(0) @binding(0) var<uniform> batch: LostVarianceBatch;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let i = u32(floor(frag.x));
  return vec4f(fftOceanCascadesLostVariance(batch.variance[i].xyz, batch.weights[i].xyz), 0.0, 0.0, 1.0);
}
