import { reefIgn } from "../reef.wgsl";
// Final image: add the bloom, expose, tone map with a filmic shoulder, vignette, dither.
struct Grade { bloomScale: f32, bloom: f32, exposure: f32, encode: f32 }
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var glow: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;
@group(0) @binding(3) var<uniform> grade: Grade;

// ACES fit (K. Narkowicz 2015) applied in a slightly desaturating way for the highlights.
fn filmic(x: vec3f) -> vec3f {
  return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),vec3f(0),vec3f(1));
}
fn srgbEncode(linearColour: vec3f) -> vec3f {
  let c = saturate(linearColour);
  return select(1.055*pow(c,vec3f(1./2.4))-0.055,c*12.92,c<=vec3f(0.0031308));
}
@fragment fn fs_main(@builtin(position) frag: vec4f, @location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureLoad(hdr,vec2i(frag.xy),0).rgb;
  let bloom = textureSampleLevel(glow,linear,uv,0.).rgb*grade.bloomScale;
  var col = mix(base,bloom,grade.bloom)*grade.exposure;
  let centred = uv*2.-1.;
  col *= 1.-0.28*dot(centred,centred)*0.5;
  col = filmic(col);
  // A gentle S-curve for contrast, and a touch more saturation lost to the tone curve.
  col = mix(col,col*col*(3.-2.*col),0.35);
  let grey = dot(col,vec3f(0.2126,0.7152,0.0722));
  col = max(mix(vec3f(grey),col,1.12),vec3f(0));
  var display = col;
  if (grade.encode>0.5) { display = srgbEncode(col); }
  // Half a code value of noise hides banding in the smooth water gradients.
  display += (reefIgn(frag.xy)-0.5)/255.;
  return vec4f(display,1);
}
