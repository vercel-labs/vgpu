import { momentShadow, momentShadowSample } from "../moments.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = 0.5 + 0.94 * (pixel.xy - 0.5 * view.size) / max(view.size.x, view.size.y);
  let m = mix(momentShadowSample(image, uv, 1), momentShadowSample(image, uv, 3), 0.38 + 0.35 * sin(view.time * 0.64));
  let z = 0.70;
  let visibility = select(momentShadow(m, z), step(z, m.x), uv.x < 0.5);
  return vec4f(vec3f(visibility), 1.0);
}
