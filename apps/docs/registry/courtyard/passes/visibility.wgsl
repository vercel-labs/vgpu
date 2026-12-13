import { CourtyardView, courtyardLight } from "../courtyard.wgsl";
import { pcssBias, PcssOptions, pcssShadowRotated } from "../../pcss-shadows/pcss.wgsl";
import { momentShadow, momentShadowSample } from "../../moment-shadow-mapping/moments.wgsl";
@group(0) @binding(0) var<uniform> camera: CourtyardView;
@group(0) @binding(1) var depth: texture_2d<f32>;
@group(0) @binding(2) var surfaces: texture_2d<f32>;
@group(0) @binding(3) var shadowMap: texture_2d<f32>;
@group(0) @binding(4) var nearest: sampler;
@group(0) @binding(5) var moments: texture_2d<f32>;

fn shade(p: vec3f, n: vec3f, pixel: vec2f, eyeDepth: f32) -> f32 {
  // Map span is 16 metres; light distances are normalized over 24 metres.
  let texels = f32(textureDimensions(shadowMap).x);
  let texel = 16.0 / texels;
  let cosine = clamp(abs(dot(n, camera.sun)), 0.12, 1.0);
  let sine = sqrt(1.0 - cosine * cosine);
  let loc = courtyardLight(camera, p + n * (0.55 * texel * sine));
  let slope = min(3.0, sine / cosine) * texel / 24.0;
  let bias = pcssBias(loc.z, slope, 0.75, 0.00052, 10u);
  let uv = loc.xy * vec2f(0.5,-0.5)+0.5;
  if (any(uv != saturate(uv))) { return 1.0; }
  if (camera.moments > 0.5) {
    let footprint = max(1.0, eyeDepth / (camera.focal * texel * cosine));
    let lod = clamp(log2(footprint), 0.0, 2.0);
    let level = i32(lod);
    var filtered = momentShadowSample(moments, uv, level);
    if (fract(lod) > 0.0) {
      filtered = mix(filtered, momentShadowSample(moments, uv, level + 1), fract(lod));
    }
    return momentShadow(filtered, loc.z - max(0.0006, bias));
  }
  // Interleave a complete, repeatable disc rotation over each 4x4 pixel tile.
  // The receiver-aware resolve integrates these phases, never a changing random seed.
  let cell = vec2u(pixel) % 4u;
  let phase = ((cell.x + 4u * cell.y) * 7u) % 16u;
  let angle = f32(phase) * 0.3926990817;
  return pcssShadowRotated(shadowMap, nearest, uv, loc.z, PcssOptions(0.305,16.0,0.255,bias), vec2f(cos(angle),sin(angle)));
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) f32 {
  let i = vec2i(pixel.xy);
  let d = textureLoad(depth,i,0).r;
  if (d <= 0.0) { return 1.0; }
  let xy = (pixel.xy - vec2f(camera.width,camera.height)*0.5)/camera.focal;
  let ray = camera.forward + xy.x*camera.right - xy.y*camera.up;
  let n = normalize(textureLoad(surfaces,i,0).xyz);
  return shade(camera.eye + d * ray, n, pixel.xy, d);
}
