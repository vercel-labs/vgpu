// The view of `simplex-noise` (page and card): the item's raw output in three panels, moving with time.
//   left    simplexNoise2 as grey (value -1 black, +1 white), drifting
//   middle  simplexNoise3Gradient: the gradient as a normal map (normalize(-dx, dy, 2) to RGB)
//   right   simplexNoise4 as grey (contrast x1.8), z and w on a circle of time, so it loops every 12 s
import { simplexNoise2, simplexNoise3Gradient, simplexNoise4 } from "../simplex-noise.wgsl";

struct View { size: vec2f, time: f32, _pad: f32 }

@group(0) @binding(0) var<uniform> view: View;

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let width = view.size.x / 3.0;
  let panel = min(u32(frag.x / width), 2u);
  let local = vec2f(frag.x - f32(panel) * width, frag.y) * (7.0 / view.size.y) + vec2f(11.7, 3.3) * f32(panel);
  var colour: vec3f;
  if (panel == 0u) {
    colour = vec3f(0.5 + 0.5 * simplexNoise2(local + vec2f(view.time * 0.3, 0.0), 0u));
  } else if (panel == 1u) {
    let g = simplexNoise3Gradient(vec3f(local, view.time * 0.25), 0u);
    colour = normalize(vec3f(-g.x, g.y, 2.0)) * 0.5 + 0.5;
  } else {
    let angle = view.time * 0.5235987755982988;
    colour = vec3f(0.5 + 0.9 * simplexNoise4(vec4f(local * 0.8, cos(angle), sin(angle)), 0u));
  }
  colour = pow(saturate(colour), vec3f(2.2));
  let seam = abs(frag.x - round(frag.x / width) * width);
  return vec4f(colour * smoothstep(1.0, 2.5, seam), 1.0);
}
