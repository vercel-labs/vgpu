import { oklabSrgbFromLinear } from "../../../oklab-color/oklab-color.wgsl";
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var<uniform> exposure: f32;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / vec2f(textureDimensions(picture)) - 0.5;
  let col = textureLoad(picture,vec2i(frag.xy),0).rgb * exposure * (1.0-0.72*dot(uv,uv));
  let mapped = 1.0 - exp(-col);
  return vec4f(oklabSrgbFromLinear(mapped),1);
}
