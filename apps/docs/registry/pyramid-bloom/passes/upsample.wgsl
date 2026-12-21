// Entry shader of one upsample pass (fullscreen effect). Samples `src`, the smaller level up[i+1],
// and is drawn with additive blending (src * 1 + dst * 1) into the level-i target, which already
// holds down[i], so the target ends up holding up[i] = down[i] + upsample(up[i+1]).
import { pyramidBloomUpsample } from "../pyramid-bloom.wgsl";

struct UpsampleParams {
  // Size of one texel of `src` (the smaller level) in uv units: 1 / textureDimensions(src).
  texel: vec2f,
  // Tent radius in texels of `src`; 1 by default.
  radius: f32,
}

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: UpsampleParams;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  return vec4f(pyramidBloomUpsample(src, samp, uv, params.texel, params.radius), 1.0);
}
