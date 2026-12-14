import { edgeLinesCoverage } from "./depth-normal-edge-lines.wgsl";
@group(0) @binding(0) var guide: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(edgeLinesCoverage(guide,vec2i(p.xy),2.));
}
