import { subpixelMorphologicalWeights } from "../subpixel-morphological-aa.wgsl";
@group(0) @binding(0) var edges: texture_2d<f32>;
@group(0) @binding(1) var area: texture_2d<f32>;
@group(0) @binding(2) var search: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return subpixelMorphologicalWeights(edges, area, search, vec2i(pos.xy));
}
