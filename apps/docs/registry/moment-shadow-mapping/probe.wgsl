import { momentShadow } from "./moments.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let m = textureLoad(image, vec2i(p.xy), 0);
  return vec4f(momentShadow(m, 0.0625), momentShadow(m, 0.375), momentShadow(m, 0.75), momentShadow(m, 0.9375));
}
