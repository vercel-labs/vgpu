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
  let coarse = unpack2x16float(pack2x16float(marks));
  return vec4f(coarse, marks - coarse);
}
