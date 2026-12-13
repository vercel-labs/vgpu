import { tilingSample } from "./histogram-preserving-tiling.wgsl";
@group(0) @binding(0) var gaussian: texture_2d<f32>;
@group(0) @binding(1) var inverse: texture_2d<f32>;
@group(0) @binding(2) var repeatLinear: sampler;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / 32.0 - vec2f(25, 4);
  return vec4f(tilingSample(gaussian, inverse, repeatLinear, uv), 0, 0, 1);
}
