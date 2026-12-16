import { xdogSharpen } from "../flow-xdog-lines.wgsl";

struct XdogGradient { sigma: f32, k: f32, p: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var flow: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var<uniform> params: XdogGradient;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let t = textureLoad(flow, vec2i(pos.xy), 0).xy;
  let normal = vec2f(-t.y, t.x);
  let widths = params.sigma * vec2f(1, params.k);
  let radius = i32(ceil(2.0 * widths.y)) - 1;
  let texel = 1.0 / vec2f(textureDimensions(src));
  var total = vec2f(0);
  var mass = vec2f(0);
  // Share samples but truncate and normalize the two kernels independently.
  for (var i = -radius; i <= radius; i++) {
    let uv = (pos.xy + f32(i) * normal) * texel;
    let rgb = textureSampleLevel(src, linearSampler, uv, 0.0).rgb;
    let z = f32(i) / widths;
    let weights = select(vec2f(0), exp(-0.5 * z * z), abs(z) < vec2f(2));
    total += weights * dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
    mass += weights;
  }
  let g = total / mass;
  return vec4f(xdogSharpen(g.x, g.y, params.p), 0, 0, 1);
}
