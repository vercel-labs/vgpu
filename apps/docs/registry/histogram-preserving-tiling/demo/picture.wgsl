import { tilingSample } from "../histogram-preserving-tiling.wgsl";
@group(0) @binding(0) var gaussian: texture_2d<f32>;
@group(0) @binding(1) var inverse: texture_2d<f32>;
@group(0) @binding(2) var repeatLinear: sampler;
struct View { size: vec2f, time: f32 }
@group(0) @binding(3) var<uniform> view: View;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * view.size) * (3.0 / view.size.y) + vec2f(view.time * 0.035, 0);
  let h = tilingSample(gaussian, inverse, repeatLinear, uv);
  let slate = mix(vec3f(0.018, 0.048, 0.09), vec3f(0.48, 0.65, 0.71), h);
  return vec4f(mix(slate, vec3f(1, 0.87, 0.63), smoothstep(0.55, 0.91, h)), 1);
}
