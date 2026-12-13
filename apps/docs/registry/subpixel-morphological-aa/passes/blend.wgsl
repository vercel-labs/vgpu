import { subpixelMorphologicalBlend } from "../subpixel-morphological-aa.wgsl";
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var weights: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return subpixelMorphologicalBlend(src, weights, vec2i(pos.xy));
}
