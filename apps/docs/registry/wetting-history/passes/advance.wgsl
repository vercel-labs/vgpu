import { wettingHistoryStep } from "../wetting-history.wgsl";
struct Settings { rates: vec2f, seconds: f32, channel: u32, reset: u32 }
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var previous: texture_2d<f32>;
@group(0) @binding(2) var source: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let texel = vec2i(frag.xy);
  let height = textureLoad(source, texel, 0)[settings.channel];
  var marks = vec2f(height);
  if (settings.reset == 0u) {
    let history = textureLoad(previous, texel, 0);
    marks = wettingHistoryStep(history.rg + history.ba, height, settings.rates, settings.seconds);
  }
  // Preserve increments below one half-float ULP over many frames.
  // Do not rely on a pack/unpack round trip surviving backend optimisation.
  // Clear 13 mantissa bits explicitly so the attachment stores an exact high part.
  let coarse = bitcast<vec2f>(bitcast<vec2u>(marks) & vec2u(0xffffe000u));
  return vec4f(coarse, marks - coarse);
}
