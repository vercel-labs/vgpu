import { octDecode, octEncodePrecise, octWrap } from "../octahedral-encoding.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

// The same graticule in the extended square and on the 24-bit normal sphere.
fn ink(n: vec3f) -> vec3f {
  let a = view.time * 0.18;
  let v = vec3f(n.x * cos(a) + n.z * sin(a), n.y, n.z * cos(a) - n.x * sin(a));
  let angles = vec2f(atan2(v.x, v.z), asin(clamp(v.y, -1.0, 1.0)));
  let lines = abs(sin(angles * 12.0));
  let grid = 1.0 - smoothstep(0.055, 0.15, min(lines.x, lines.y));
  return mix(0.5 + 0.5 * v, vec3f(0.04, 0.06, 0.1), 0.65 * grid);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = (frag.xy - 0.5 * view.size) / min(view.size.x * 0.266, view.size.y * 0.42);
  let tile = (p + vec2f(0.91, 0)) * 1.26;
  let ball = (p - vec2f(0.98, 0)) * 1.16;
  let edge = max(abs(tile.x), abs(tile.y));
  var rgb = vec3f(0.035, 0.046, 0.072) + 0.055 * exp(-dot(p, p));
  if (edge < 1.10) {
    rgb = ink(octDecode(octWrap(tile * vec2f(1, -1)))) * select(0.46, 1.0, edge <= 1.0);
  }
  if (dot(ball, ball) < 1.0) {
    let n = vec3f(ball.x, -ball.y, sqrt(1.0 - dot(ball, ball)));
    rgb = ink(octDecode(octEncodePrecise(n, 12u)));
  }
  return vec4f(rgb, 1);
}
