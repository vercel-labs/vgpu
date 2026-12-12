// The view of `curl-noise` (page and card): the velocity on the slice z = 0 of a field that moves with
// time. Each pixel follows the field forwards and backwards for 14 steps of 1.5 pixels, averaging a white
// noise (pcg-hash) along the way, so the noise is smeared into streamlines; the colour is the direction
// of the velocity in the slice, its brightness the speed.
import { curlNoise3 } from "../curl-noise.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";

struct View { size: vec2f, time: f32, _pad: f32 }

@group(0) @binding(0) var<uniform> view: View;

fn fieldAt(pixel: vec2f) -> vec3f {
  return curlNoise3(vec3f(pixel * (3.0 / view.size.y), 0.0), view.time * 0.4, 0u);
}

fn dots(pixel: vec2f) -> f32 {
  return pcgHashToUnit(pcgHash2d(vec2u(pixel + 8192.0)).x);
}

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let here = fieldAt(frag.xy);
  var sum = dots(frag.xy);
  var forwards = frag.xy;
  var backwards = frag.xy;
  for (var i = 0; i < 14; i += 1) {
    forwards += normalize(fieldAt(forwards).xy + 1e-6) * 1.5;
    backwards -= normalize(fieldAt(backwards).xy + 1e-6) * 1.5;
    sum += dots(forwards) + dots(backwards);
  }
  let streak = sum / 29.0;
  let angle = atan2(here.y, here.x);
  let hue = 0.5 + 0.5 * cos(angle + vec3f(0.0, 2.0943951, 4.1887902));
  let speed = saturate(length(here.xy) / 2.5);
  let colour = mix(vec3f(0.02, 0.025, 0.04), hue * (0.35 + 0.65 * speed), smoothstep(0.3, 0.7, streak));
  return vec4f(colour * colour, 1.0);
}
