import { steppedGradientFiltered } from "../../../stepped-gradient/stepped-gradient.wgsl";
import { filmicToneCurvesHable, FILMIC_TONE_CURVES_HABLE_DEFAULT } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<storage,read> flags: array<u32>;
@group(0) @binding(2) var<uniform> inspect: u32;
@group(0) @binding(3) var source: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy/vec2f(textureDimensions(image));
  let vignette = 1.0-dot(uv-0.5,uv-0.5)*0.76;
  // Quantise only the scattered light, preserving the original hue and window detail.
  let base = textureLoad(source,vec2i(p.xy),0).rgb;
  let glow = max(textureLoad(image,vec2i(p.xy),0).rgb-base,vec3f(0));
  let peak = max(glow.r,max(glow.g,glow.b));
  let halo = steppedGradientFiltered(sqrt(peak),fwidth(sqrt(peak)),8u);
  let hdr = base + glow * mix(1.0, halo*halo/max(peak,1e-5), smoothstep(.012,.045,peak));
  let rgb = filmicToneCurvesHable(hdr*1.65*vignette,FILMIC_TONE_CURVES_HABLE_DEFAULT);
  var out = pow(max(rgb,vec3f(0)),vec3f(0.4545));
  if (inspect==1u) {
    let q = (uv-0.5)*vec2f(80,92)+vec2f(36,42);
    let tile = vec2i(floor(q));
    out *= 0.22;
    if (all(tile>=vec2i(0)) && all(tile<vec2i(72,84)) && all(fract(q)>vec2f(0.14))) {
      out += select(vec3f(0.49,0.13,0.11),vec3f(0.14,0.89,0.74),flags[(83-tile.y)*72+tile.x]!=0u);
    }
  }
  return vec4f(out,1);
}
