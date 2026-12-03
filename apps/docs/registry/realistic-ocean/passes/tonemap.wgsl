// Last pass of the realistic-ocean example: adds the bloom to the HDR picture, grades it (white
// balance, saturation, a gentle vignette), applies the filmic curve and writes the output
// (sRGB-encoded here when the output format does not do it).
import { realisticOceanEncodeSrgb, realisticOceanToneMap } from "../realistic-ocean.wgsl";

struct ToneMap {
  // Mix of the bloom into the picture, 0..1 (pyramid-bloom's composite).
  bloomIntensity: f32,
  // pyramid-bloom's `scale`: 1 / levels.
  bloomScale: f32,
  // 1 when the output format stores linear values as they are (not an `-srgb` format).
  encodeSrgb: f32,
  // Saturation around the luminance, 1 = unchanged.
  saturation: f32,
  // Per-channel gain before the curve (white balance).
  balance: vec3f,
  // Darkening at the corners, 0 = none.
  vignette: f32,
}

// Luminance above which highlights are compressed logarithmically before the filmic curve:
// L -> KNEE (1 + ln(L / KNEE)). The curve alone clips everything above about 10 to the same white,
// so the sun path near the camera, tens of times brighter than white, would be a flat plateau;
// compressed, a glint 20 times white (4.6) still reads brighter than one 5 times white (2.9).
const KNEE: f32 = 1.2;

@group(0) @binding(0) var<uniform> tone: ToneMap;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scene = textureSampleLevel(hdr, linearSampler, uv, 0.0).rgb;
  let blur = textureSampleLevel(bloom, linearSampler, uv, 0.0).rgb * tone.bloomScale;
  var c = mix(scene, blur, tone.bloomIntensity) * tone.balance;
  let raw = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  if (raw > KNEE) {
    c *= KNEE * (1.0 + log(raw / KNEE)) / raw;
  }
  let luminance = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  // Saturate the mid-tones only: highlights keep their colour and roll off to white in the curve.
  let saturation = mix(tone.saturation, 1.0, smoothstep(0.6, 3.0, luminance));
  c = max(mix(vec3f(luminance), c, saturation), vec3f(0.0));
  let d = (uv - 0.5) * vec2f(1.0, 0.75);
  c *= 1.0 - tone.vignette * dot(d, d) * 2.0;
  let color = realisticOceanToneMap(c);
  let encoded = select(color, realisticOceanEncodeSrgb(color), tone.encodeSrgb > 0.5);
  return vec4f(encoded, 1.0);
}
