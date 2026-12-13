import { temporalReprojectionAaYCoCg, temporalReprojectionAaClampYCoCg } from "../temporal-reprojection-aa.wgsl";

struct TemporalParams { weight: f32 }
@group(0) @binding(0) var current: texture_2d<f32>;
@group(0) @binding(1) var motion: texture_2d<f32>;
@group(0) @binding(2) var history: texture_2d<f32>;
@group(0) @binding(3) var linearClamp: sampler;
@group(0) @binding(4) var<uniform> params: TemporalParams;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let now = textureLoad(current, p, 0);
  let flow = textureLoad(motion, p, 0);
  let prev = pos.xy + flow.xy;
  let size = textureDimensions(current);
  if (params.weight == 0.0 || flow.b < 0.5 || any(prev < vec2f(0.5)) || any(prev > vec2f(size) - 0.5)) {
    return now;
  }
  var colour = textureSampleLevel(history, linearClamp, prev / vec2f(size), 0.0).rgb;
  {
    var lo = temporalReprojectionAaYCoCg(now.rgb);
    var hi = lo;
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let q = clamp(p + vec2i(x,y), vec2i(0), vec2i(size) - 1);
        let sample = temporalReprojectionAaYCoCg(textureLoad(current, q, 0).rgb);
        lo = min(lo, sample);
        hi = max(hi, sample);
      }
    }
    colour = temporalReprojectionAaClampYCoCg(colour, lo, hi);
  }
  return vec4f(saturate(mix(now.rgb, colour, params.weight)), now.a);
}
