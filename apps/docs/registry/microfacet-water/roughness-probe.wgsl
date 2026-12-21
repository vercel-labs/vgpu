// Entry shader of the GPU test of `microfacetWaterFilteredRoughness` (gpu.test.ts). Renders a 100 x 1
// rgba32float target: texel i holds the function's result for `batch.inputs[i].x` (roughness) and
// `batch.inputs[i].y` (lostVariance) in x.
import { microfacetWaterFilteredRoughness } from "./microfacet-water.wgsl";

struct RoughnessBatch {
  inputs: array<vec4f, 100>,
}

@group(0) @binding(0) var<uniform> batch: RoughnessBatch;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let i = u32(floor(frag.x));
  return vec4f(microfacetWaterFilteredRoughness(batch.inputs[i].x, batch.inputs[i].y), 0.0, 0.0, 1.0);
}
