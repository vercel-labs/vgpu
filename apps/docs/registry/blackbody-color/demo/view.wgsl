// Seven bars of metal, each hotter than the last, glowing in the dark.
import { blackbodyColor } from "../blackbody-color.wgsl";
struct View { size: vec2f, time: f32, pad: f32 }
@group(0) @binding(0) var<uniform> view: View;
const COUNT = 7.0;
fn kelvin(i: f32) -> f32 { return 950.0 * pow(12.5, (i + 0.35 * sin(0.7 * view.time + i)) / (COUNT - 1.0)); }
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy - 0.5 * view.size) / min(view.size.y, view.size.x * 0.5625);
  var c = vec3f(0.0035, 0.004, 0.006);
  for (var i = 0.0; i < COUNT; i += 1.0) {
    let t = kelvin(i);
    let q = p - vec2f((i - 0.5 * (COUNT - 1.0)) * 0.225, 0.0);
    let d = length(vec2f(q.x, max(abs(q.y) - 0.27, 0.0)));
    // Each bar is exposed for itself, so hue is what differs; the halo carries its colour into the air.
    let shown = blackbodyColor(t, t) * mix(0.5, 2.1, i / (COUNT - 1.0));
    let round_ = sqrt(max(1.0 - (d / 0.052) * (d / 0.052), 0.0));
    c += shown * ((1.0 - smoothstep(0.050, 0.053, d)) * (0.35 + 0.75 * round_) + 0.030 * exp(-14.0 * max(d - 0.05, 0.0)) + 0.012 * exp(-4.0 * d));
  }
  return vec4f(encode(1.0 - exp(-1.5 * c)), 1.0);
}
