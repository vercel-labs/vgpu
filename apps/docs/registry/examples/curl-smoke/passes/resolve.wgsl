import { oklabSrgbFromLinear } from "../../../oklab-color/oklab-color.wgsl";
@group(0) @binding(0) var light: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy / vec2f(textureDimensions(light)) - 0.5;
  let c = textureLoad(light, vec2i(pos.xy), 0).rgb;
  let base = vec3f(0.003, 0.005, 0.012) * exp(-5.0 * dot(p, p));
  return vec4f(oklabSrgbFromLinear(base + c / (1.0 + c)), 1.0);
}
