import { subpixelMorphologicalEdges } from "../subpixel-morphological-aa.wgsl";
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return vec4f(subpixelMorphologicalEdges(src, vec2i(pos.xy)), 0.0, 0.0);
}
