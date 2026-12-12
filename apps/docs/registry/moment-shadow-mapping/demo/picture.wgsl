import { momentShadow } from "../moments.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> view: View;

// Four explicit loads keep this preview independent of float32 filtering support.
fn sampleLevel(uv: vec2f, level: i32) -> vec4f {
  let size = vec2i(textureDimensions(image, level));
  let pos = uv * vec2f(size) - 0.5;
  let lo = clamp(vec2i(floor(pos)), vec2i(0), size - 1);
  let hi = min(lo + 1, size - 1);
  let w = fract(pos);
  let top = mix(textureLoad(image, lo, level), textureLoad(image, vec2i(hi.x, lo.y), level), w.x);
  let bottom = mix(textureLoad(image, vec2i(lo.x, hi.y), level), textureLoad(image, hi, level), w.x);
  return mix(top, bottom, w.y);
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = 0.5 + 0.94 * (pixel.xy - 0.5 * view.size) / max(view.size.x, view.size.y);
  let m = mix(sampleLevel(uv, 1), sampleLevel(uv, 3), 0.38 + 0.35 * sin(view.time * 0.64));
  let z = 0.70;
  let visibility = select(momentShadow(m, z), step(z, m.x), uv.x < 0.5);
  return vec4f(vec3f(visibility), 1.0);
}
