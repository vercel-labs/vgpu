import { depthFootprint, depthFootprintGather } from "./depth-footprint.wgsl";
@group(0) @binding(0) var stripes: texture_2d<f32>;
@group(0) @binding(1) var point: sampler;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  // Sweep both sides of two adjacent centres at 1/16384 texel intervals.
  let t = floor(p.y) + 1.0 + (floor(p.x) - 256.0) / 16384.0;
  let uv = vec2f((t + .5) / 4.0, .5);
  let pair = depthFootprintGather(stripes, point, uv, .5, 0.0);
  let feather = select(.0015, .0006, p.y > 1.0);
  let soft = depthFootprint(vec4f(.5 - .25 * feather), vec2f(.5), .5, feather);
  let hard = depthFootprint(vec4f(.49), vec2f(.5), .5, 0.0);
  return vec4f(pair, soft.x, hard.x);
}
