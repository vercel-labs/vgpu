import { oklabSrgbFromLinear } from "../../../oklab-color/oklab-color.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / vec2f(textureDimensions(image)) - 0.5;
  let x = textureLoad(image, vec2i(pos.xy), 0).rgb * (1.22 - dot(uv, uv));
  // Narkowicz's filmic fit, evaluated after averaging linear radiance.
  let mapped = saturate(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14));
  return vec4f(oklabSrgbFromLinear(mapped), 1.0);
}
