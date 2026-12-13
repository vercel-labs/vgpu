import { lumaEdgeAa } from "../luma-edge-aa.wgsl";
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return lumaEdgeAa(src, vec2i(p.xy));
}
