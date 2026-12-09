// Entry shader of one downsample pass (fullscreen effect). Renders level i from `src`, which is the
// input (for level 0) or level i-1. The output target is half the size of `src`.
import { pyramidBloomDownsample, pyramidBloomDownsampleFirefly } from "../pyramid-bloom.wgsl";

struct DownsampleParams {
  // Size of one texel of `src` in uv units: 1 / textureDimensions(src).
  texel: vec2f,
  // Non-zero enables firefly suppression; the wiring sets it only for the first downsample.
  firefly: u32,
}

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: DownsampleParams;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var color: vec3f;
  if (params.firefly != 0u) {
    color = pyramidBloomDownsampleFirefly(src, samp, uv, params.texel);
  } else {
    color = pyramidBloomDownsample(src, samp, uv, params.texel);
  }
  return vec4f(color, 1.0);
}
