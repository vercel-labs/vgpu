import { tilingSample, tilingTriangle } from "../histogram-preserving-tiling.wgsl";
@group(0) @binding(0) var gaussian: texture_2d<f32>;
@group(0) @binding(1) var inverse: texture_2d<f32>;
@group(0) @binding(2) var repeatLinear: sampler;
struct View { size: vec2f, time: f32 }
@group(0) @binding(3) var<uniform> view: View;
@group(0) @binding(4) var original: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let panel = 3.0 * frag.x / view.size.x;
  if (min(fract(panel), 1.0 - fract(panel)) < 0.004) { return vec4f(0.01,0.02,0.04,1); }
  let uv = vec2f(fract(panel) * view.size.x / 3.0, frag.y) * (7.0 / view.size.y) + vec2f(view.time * 0.035, 0);
  var h = 0.0;
  if (panel < 1.0) {
    h = textureSampleLevel(original, repeatLinear, uv, 0.0).r;
  } else if (panel < 2.0) {
    let triangle = tilingTriangle(original, repeatLinear, uv, 2.0);
    h = dot(triangle.samples, triangle.weights);
  } else {
    h = tilingSample(gaussian, inverse, repeatLinear, uv);
  }
  let slate = mix(vec3f(0.018, 0.048, 0.09), vec3f(0.48, 0.65, 0.71), h);
  return vec4f(mix(slate, vec3f(1, 0.87, 0.63), smoothstep(0.55, 0.91, h)), 1);
}
