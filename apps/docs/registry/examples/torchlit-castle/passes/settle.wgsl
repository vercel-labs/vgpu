// Temporal anti-aliasing: average jittered frames along motion, and let the
// 3 x 3 neighbourhood veto anything that no longer belongs.
// On a phone a lit window is only a few pixels wide, so the jitter alone moves it in and out
// of that neighbourhood, and a strict veto makes it blink. Alpha counts the frames since
// anything last moved at a pixel, and once that has been a while, the veto turns gentle.
// It also remembers for 15 frames, in steps of 64, that a flame was here: flames have no motion
// vectors, so around them the average stays short enough to follow the fire.
import { Frame, sane } from "../shared.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sceneMap: texture_2d<f32>;
@group(0) @binding(2) var historyMap: texture_2d<f32>;
@group(0) @binding(3) var motionMap: texture_2d<f32>;
@group(0) @binding(4) var depthMap: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;

fn squash(c: vec3f) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b))); }
fn stretch(c: vec3f) -> vec3f { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }

fn smoothHistory(uv: vec2f) -> vec3f {
  let spot = uv * frame.size;
  let c = floor(spot - 0.5) + 0.5;
  let f = spot - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (c - 1.0) / frame.size;
  let t3 = (c + 2.0) / frame.size;
  let t12 = (c + w2 / w12) / frame.size;
  var sum = textureSampleLevel(historyMap, linear, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  sum += textureSampleLevel(historyMap, linear, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  sum += textureSampleLevel(historyMap, linear, vec2f(t12.x, t12.y), 0.0).rgb * w12.x * w12.y;
  sum += textureSampleLevel(historyMap, linear, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  sum += textureSampleLevel(historyMap, linear, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  let total = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(sum / total, vec3f(0.0));
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = vec2i(position.xy);
  let last = vec2i(frame.size) - 1;
  var low = vec3f(1.0);
  var high = vec3f(0.0);
  var sharp = vec3f(0.0);
  var total = 0.0;
  var front = texel;
  var nearest = -1.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let at = clamp(texel + vec2i(x, y), vec2i(0), last);
      let c = squash(textureLoad(sceneMap, at, 0).rgb);
      low = min(low, c);
      high = max(high, c);
      let o = vec2f(f32(x), f32(y)) + frame.jitter * frame.size * vec2f(0.5, -0.5) * -1.0;
      let w = exp(-2.2 * dot(o, o));
      sharp += c * w;
      total += w;
      let d = textureLoad(depthMap, at, 0).x;
      if (d > nearest) { nearest = d; front = at; }
    }
  }
  let now = sharp / total;
  let uv = position.xy / frame.size + textureLoad(motionMap, front, 0).xy;
  if (frame.fresh == 1u || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(stretch(now), 0.0); }
  let past = squash(smoothHistory(uv));
  let moved = length((uv - position.xy / frame.size) * frame.size) + frame.moved;
  let memory = textureLoad(historyMap, texel, 0).a;
  let lit = textureLoad(sceneMap, texel, 0).a - 1.0; // the flames add their cover to alpha
  let burned = select(max(floor(memory / 64.0) - 1.0, 0.0), 15.0, lit > 0.02);
  let calm = select(0.0, min(memory % 64.0 + 1.0, 60.0), moved < 0.05 && lit < 7.0); // 8 or more: a flame flying past, which must not linger
  let still = smoothstep(6.0, 16.0, calm); // by then the strict veto has cleared out whatever passed by
  let vetoed = clamp(past, low, high);
  // Pull a still pixel toward its neighbourhood instead of snapping it there: a slit thinner than
  // a pixel is missing altogether from some frames, while real changes of light last longer.
  let held = mix(past, vetoed, mix(1.0, 0.07, still));
  let share = mix(mix(0.09, 0.055, still), 0.022, smoothstep(16.0, 60.0, calm)); // the longer it holds still, the longer the average
  return vec4f(sane(stretch(mix(held, now, mix(share, max(share, 0.14), burned / 15.0)))), calm + 64.0 * burned);
}
