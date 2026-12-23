// An edge-aware blur with holes (a-trous): each round reaches twice as far as the one before. What it
// may mix is decided by the surfaces alone: the same side of the same plane. The soft light needs all
// rounds. The light of torches has sharp shadows and little noise, so it only gets the first ones.
import { Frame, luminance, viewRay } from "../shared.wgsl";

struct Round { reach: i32, fire: u32 }
struct Output { @location(0) fire: vec4f, @location(1) soft: vec4f }
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> round_: Round;
@group(0) @binding(2) var fireMap: texture_2d<f32>;
@group(0) @binding(3) var softMap: texture_2d<f32>;
@group(0) @binding(4) var guideMap: texture_2d<f32>;

fn place(texel: vec2i, z: f32) -> vec3f { return viewRay(frame, (vec2f(texel) + 0.5) / frame.half) * z; }

@fragment fn fs_main(@builtin(position) position: vec4f) -> Output {
  let texel = vec2i(position.xy);
  let guide = textureLoad(guideMap, texel, 0);
  var fire = textureLoad(fireMap, texel, 0).rgb;
  var soft = textureLoad(softMap, texel, 0).rgb;
  if (guide.w <= 0.0) { return Output(vec4f(fire, 1.0), vec4f(soft, 1.0)); }
  let p = place(texel, guide.w);
  let level = luminance(fire);
  var fires = 1.0;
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
      soft += textureLoad(softMap, at, 0).rgb * w;
      total += w;
      if (round_.fire == 1u) {
        let c = textureLoad(fireMap, at, 0).rgb;
        let near = w * exp(-abs(luminance(c) - level) / (0.6 * level + 0.05));
        fire += c * near;
        fires += near;
      }
    }
  }
  return Output(vec4f(fire / fires, 1.0), vec4f(soft / total, 1.0));
}
