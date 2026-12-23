// An edge-aware blur with holes (a-trous): each round reaches twice as far as the one before. What it
// may mix is decided by the surfaces alone: the same side of the same plane. The soft light needs all
// rounds. The share of torch light that arrives draws the shadows, so it only gets the first ones.
import { Frame, viewRay } from "../shared.wgsl";

struct Round { reach: i32, shadows: u32 }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> round_: Round;
@group(0) @binding(2) var softMap: texture_2d<f32>;
@group(0) @binding(3) var guideMap: texture_2d<f32>;

fn place(texel: vec2i, z: f32) -> vec3f { return viewRay(frame, (vec2f(texel) + 0.5) / frame.half) * z; }

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let guide = textureLoad(guideMap, texel, 0);
  let own = textureLoad(softMap, texel, 0);
  if (guide.w <= 0.0) { return own; }
  let p = place(texel, guide.w);
  var sum = own;
  var total = 1.0;
  let kernel = array<f32, 3>(1.0, 2.0 / 3.0, 1.0 / 6.0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      if (x == 0 && y == 0) { continue; }
      let at = texel + vec2i(x, y) * round_.reach;
      if (any(at < vec2i(0)) || any(at >= vec2i(frame.half))) { continue; }
      let g = textureLoad(guideMap, at, 0);
      if (g.w <= 0.0) { continue; }
      let off = abs(dot(guide.xyz, place(at, g.w) - p));
      let w = kernel[abs(x)] * kernel[abs(y)] * exp(-off / (0.0025 * guide.w + 0.01)) * pow(max(dot(guide.xyz, g.xyz), 0.0), 40.0);
      sum += textureLoad(softMap, at, 0) * w;
      total += w;
    }
  }
  sum /= total;
  return vec4f(sum.rgb, select(own.a, sum.a, round_.shadows == 1u));
}
