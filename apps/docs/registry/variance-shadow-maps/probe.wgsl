import { varianceShadow } from "./variance-shadow-maps.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec2f {
  let m = textureLoad(image, vec2i(p.xy), 0).xy;
  return vec2f(varianceShadow(m,0.875,0.00001,0.2), varianceShadow(m,0.51,0.001,0.0));
}
