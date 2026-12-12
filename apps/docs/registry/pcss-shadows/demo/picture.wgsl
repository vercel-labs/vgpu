import { PcssOptions, pcssShadowRotated } from "../pcss.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;
@group(0) @binding(2) var<uniform> view: View;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = (pixel.xy - view.size * 0.5) / max(view.size.x, view.size.y * 1.4) + vec2f(0.5, 0.515);
  let light = PcssOptions(4.0, 10.0, 0.34 + 0.2 * sin(view.time * 0.6), 0.002);
  let angle = 6.2831853 * fract(52.982 * fract(dot(pixel.xy, vec2f(0.06711, 0.00584))));
  let visibility = pcssShadowRotated(depths, nearest, uv, 8.0, light, vec2f(cos(angle), sin(angle)));
  return vec4f(vec3f(visibility), 1.0);
}
