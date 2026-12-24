// The camera's light meter: one pixel, weighted toward the middle, and slow to react.
import { Frame, luminance, sane } from "../shared.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var glowMap: texture_2d<f32>; // the bloom, which is the picture blurred
@group(0) @binding(2) var lastMeter: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var<uniform> glow: vec4f;     // x: what one unit of the bloom is worth

@fragment fn fs_main() -> @location(0) vec4f {
  var sum = 0.0;
  var total = 0.0;
  for (var y = 0; y < 14; y++) {
    for (var x = 0; x < 14; x++) {
      let uv = (vec2f(f32(x), f32(y)) + 0.5) / 14.0;
      let o = (uv - vec2f(0.5, 0.55)) * 2.0;
      let w = exp(-1.4 * dot(o, o)) + 0.05;
      sum += w * log2(luminance(sane(textureSampleLevel(glowMap, linear, uv, 0.0).rgb)) * glow.x + 0.004);
      total += w;
    }
  }
  // Dusk stays dusky: only bright scenes are pulled down, and not all the way.
  let wanted = clamp(pow(0.062 / exp2(sum / total), 0.80), 0.16, 0.92);
  let last = textureLoad(lastMeter, vec2i(0), 0).x;
  let speed = select(1.1, 3.0, wanted < last);
  return vec4f(select(mix(last, wanted, 1.0 - exp(-speed * frame.dt)), wanted, frame.fresh == 1u || last <= 0.0), 0.0, 0.0, 1.0);
}
