import { tilingSample } from "./histogram-preserving-tiling.wgsl";
@group(0) @binding(0) var gaussian: texture_2d<f32>;
@group(0) @binding(1) var inverse: texture_2d<f32>;
@group(0) @binding(2) var repeatLinear: sampler;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / 32.0 - vec2f(25, 4);
  let fractional = (frag.xy + vec2f(0.5, 0.25)) / 64.0;
  // Each row spans a short horizontal line centred on a different lattice edge.
  let y = frag.y * 0.087 - 2.0;
  let edge = (frag.y - 32.5) * 0.5 + y / sqrt(3.0);
  let line = vec2f(edge + (frag.x - 512.0) / 65536.0, y);
  return vec4f(tilingSample(gaussian, inverse, repeatLinear, uv),
    tilingSample(gaussian, inverse, repeatLinear, fractional), tilingSample(gaussian, inverse, repeatLinear, line), 1);
}
