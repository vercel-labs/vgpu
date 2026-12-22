import { depthFootprint, depthFootprintGather } from "./depth-footprint.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var point: sampler;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let phase = (p.xy-.5)/16.0;
  let uv = .25+.5*phase;
  let hard = depthFootprintGather(image, point, uv, .6, 0.0);
  let soft = depthFootprint(vec4f(-2,1,3,0), phase, 1.5, 2.0);
  return vec4f(hard,soft);
}
