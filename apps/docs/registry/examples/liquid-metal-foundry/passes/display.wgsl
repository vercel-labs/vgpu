import { filmicToneCurvesPbrNeutral } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
import { oklabSrgbFromLinear } from "../../../oklab-color/oklab-color.wgsl";

struct Settings { size: vec2f, scale: f32 }
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var glow: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / settings.size;
  let metal = textureSample(image,linear,uv).rgb;
  let haze = textureSample(glow,linear,uv).rgb * settings.scale;
  let hdr = metal + 0.075*haze;
  // Compress each channel separately in the molten metal to preserve the amber core.
  let warm = smoothstep(0.24,1.1,hdr.r-hdr.b);
  let mapped = mix(filmicToneCurvesPbrNeutral(hdr),hdr/(hdr+vec3f(0.58,0.84,1.25)),warm);
  return vec4f(oklabSrgbFromLinear(mapped),1);
}
