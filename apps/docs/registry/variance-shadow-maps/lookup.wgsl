import { varianceShadowSample } from "./variance-shadow-maps.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec2f {
  return varianceShadowSample(image,(p.xy+0.5)/vec2f(textureDimensions(image)));
}
