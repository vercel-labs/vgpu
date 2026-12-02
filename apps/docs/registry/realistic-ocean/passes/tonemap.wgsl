// Last pass of the realistic-ocean example: adds the bloom to the HDR picture, applies the filmic
// curve, and writes the output (sRGB-encoded here when the output format does not do it).
import { realisticOceanEncodeSrgb, realisticOceanToneMap } from "../realistic-ocean.wgsl";

struct ToneMap {
  // Mix of the bloom into the picture, 0..1 (pyramid-bloom's composite).
  bloomIntensity: f32,
  // pyramid-bloom's `scale`: 1 / levels.
  bloomScale: f32,
  // 1 when the output format stores linear values as they are (not an `-srgb` format).
  encodeSrgb: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> tone: ToneMap;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scene = textureSampleLevel(hdr, linearSampler, uv, 0.0).rgb;
  let blur = textureSampleLevel(bloom, linearSampler, uv, 0.0).rgb * tone.bloomScale;
  let color = realisticOceanToneMap(mix(scene, blur, tone.bloomIntensity));
  let encoded = select(color, realisticOceanEncodeSrgb(color), tone.encodeSrgb > 0.5);
  return vec4f(encoded, 1.0);
}
