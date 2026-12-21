// The raw output of `gerstner-waves`: the height of the summed default waves seen from straight
// above, as grey. 0 (rest level) is mid grey, +range white, -range black, with a fixed range so the
// picture does not pump. The shorter side of the output covers `extent` metres around the origin;
// image x is world x, image rows (downwards) are world z.
import { GerstnerWaves, gerstnerDisplacement } from "../gerstner.wgsl";

struct Settings {
  // Metres covered by the output: extent * (width, height) / min(width, height).
  span: vec2f,
  // Seconds, passed to gerstnerDisplacement.
  time: f32,
  // Height drawn as white, metres; its negative is black.
  range: f32,
  // 1: the output is an `-srgb` format, which encodes on write, so the grey is decoded first.
  decode: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var<uniform> waves: GerstnerWaves;

// Fixed-point steps from a world point to the rest position that lands on it. The horizontal
// displacement changes by at most the sum of the steepness values (0.8) per metre, so each step
// shrinks the error by that factor or more.
const REST_STEPS: u32 = 8u;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let world = (uv - 0.5) * settings.span;
  var rest = world;
  for (var i = 0u; i < REST_STEPS; i++) {
    rest = world - gerstnerDisplacement(waves, rest, settings.time).xz;
  }
  let height = gerstnerDisplacement(waves, rest, settings.time).y;
  // A display value: the same bytes in an `rgba8unorm` thumbnail and on a canvas.
  var grey = saturate(0.5 + 0.5 * height / settings.range);
  if (settings.decode > 0.5) {
    grey = select(pow((grey + 0.055) / 1.055, 2.4), grey / 12.92, grey <= 0.04045);
  }
  return vec4f(vec3f(grey), 1.0);
}
