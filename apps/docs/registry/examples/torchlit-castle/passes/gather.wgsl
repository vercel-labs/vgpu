// Average the blurred light over time, following each surface as it tumbles. A steady share of every
// frame goes in, and the past only counts where it shows the same surface.
import { FIRE, Frame, lightPixel } from "../shared.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var fireMap: texture_2d<f32>;
@group(0) @binding(2) var softMap: texture_2d<f32>;
@group(0) @binding(3) var guideMap: texture_2d<f32>;
@group(0) @binding(4) var motionMap: texture_2d<f32>;
@group(0) @binding(5) var lastLight: texture_2d<f32>;
@group(0) @binding(6) var lastGuide: texture_2d<f32>;

const SHARE = 0.085;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let guide = textureLoad(guideMap, texel, 0);
  if (guide.w <= 0.0) { return vec4f(0.0); }
  let soft = textureLoad(softMap, texel, 0);
  let now = soft.rgb + FIRE * min(textureLoad(fireMap, texel, 0).x * soft.a, 40.0);
  if (frame.fresh == 1u) { return vec4f(now, 1.0); }
  let spot = vec2f(texel) + textureLoad(motionMap, lightPixel(frame, texel), 0).xy * frame.half; // exactly itself where nothing moved
  let corner = floor(spot);
  let f = spot - corner;
  var past = vec3f(0.0);
  var found = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u);
    let at = vec2i(corner) + o;
    if (any(at < vec2i(0)) || any(at >= vec2i(frame.half))) { continue; }
    let g = textureLoad(lastGuide, at, 0);
    if (g.w <= 0.0 || abs(g.w - guide.w) > 0.05 * guide.w + 0.05 || dot(g.xyz, guide.xyz) < 0.75) { continue; }
    let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y));
    past += textureLoad(lastLight, at, 0).rgb * w;
    found += w;
  }
  if (found < 0.05) { return vec4f(now, 1.0); }
  return vec4f(mix(past / found, now, SHARE), 1.0);
}
