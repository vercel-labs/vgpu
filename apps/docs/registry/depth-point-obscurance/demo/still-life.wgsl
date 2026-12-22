import { orbitEye } from "../../page-support/orbit.wgsl";
struct View { size: vec2f, time: f32, orbit: vec3f }
@group(0) @binding(0) var<uniform> view: View;

fn stepBox(p: vec3f, halfSize: vec3f) -> f32 {
  let d = abs(p) - halfSize;
  return length(max(d, vec3f(0))) + min(max(d.x, max(d.y, d.z)), 0.0);
}

fn scene(p: vec3f) -> f32 {
  var d = min(p.y, min(p.z + 1.9, p.x + 2.4));
  for (var i = 0; i < 5; i++) {
    let h = 0.14 * f32(i + 1);
    d = min(d, stepBox(p - vec3f(0.62 + 0.42 * f32(i), h, -0.65), vec3f(0.21, h, 1.25)));
  }
  d = min(d, length(p - vec3f(-0.64, 0.8, -0.52)) - 0.8);
  d = min(d, length(p - vec3f(-0.22, 0.39, 0.67)) - 0.39);
  d = min(d, length(p - vec3f(1.46, 1.035, 0.14)) - 0.195);
  let q = p - vec3f(-1.67, 0.0, 0.61);
  let flutes = 0.016 * cos(24.0 * atan2(q.x, q.z));
  d = min(d, max(length(q.xz) - 0.35 + flutes, p.y - 1.04));
  return min(d, length(q - vec3f(0, 1.32, 0)) - 0.28);
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) f32 {
  let eye = orbitEye(vec3f(1.5 + 0.5 * sin(view.time * 0.25), 2.63, 4.5), vec3f(0, 0.62, 0), view.orbit);
  let forward = normalize(vec3f(0, 0.62, 0) - eye);
  let right = normalize(cross(forward, vec3f(0,1,0)));
  let xy = (pixel.xy - view.size * 0.5) * vec2f(1.0, -1.0) / view.size.y;
  let dir = forward + (xy.x * right + xy.y * cross(right, forward)) * 0.72;
  var z = 0.5;
  for (var i = 0; i < 96; i++) {
    let distance = scene(eye + dir * z);
    if (distance < 0.0001) { return z; }
    z += 0.69 * distance;
    if (z > 18.0) { break; }
  }
  return 0.0;
}
