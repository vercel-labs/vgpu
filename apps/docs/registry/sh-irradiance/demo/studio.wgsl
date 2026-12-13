// The environment of `sh-irradiance`'s page and card, drawn into an equirectangular rgba16float target
// (y up, the item's convention): a dim studio with a large warm softbox, a cool strip light behind, a
// small hot lamp low on one side and a warm floor, turning around y with time. Linear radiance.
import { shEquirectDirection } from "../sh-irradiance.wgsl";

struct Studio {
  time: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
}

@group(0) @binding(0) var<uniform> studio: Studio;

// A soft-edged rectangle on the sphere around `centre` (unit), half extents in radians.
fn panel(d: vec3f, centre: vec3f, up: vec3f, halfSize: vec2f, softness: f32) -> f32 {
  let right = normalize(cross(up, centre));
  let top = cross(centre, right);
  let facing = dot(d, centre);
  let p = vec2f(dot(d, right), dot(d, top)) / max(facing, 1e-3);
  let edge = abs(p) - tan(halfSize);
  return select(0.0, 1.0 - smoothstep(-softness, softness, max(edge.x, edge.y)), facing > 0.0);
}

fn studioRadiance(d: vec3f) -> vec3f {
  let up = vec3f(0.0, 1.0, 0.0);
  let horizon = exp(-abs(d.y) * 6.0);
  var color = mix(vec3f(0.012, 0.013, 0.018), vec3f(0.04, 0.034, 0.03), horizon);
  if (d.y < 0.0) {
    color = mix(vec3f(0.05, 0.036, 0.026), vec3f(0.022, 0.017, 0.014), saturate(-d.y * 1.6));
  }
  // The key softbox above and in front of the row, a cool strip behind it, a warm lamp to the left.
  color += vec3f(6.0, 5.0, 3.9) * panel(d, normalize(vec3f(0.7, 0.75, 0.6)), up, vec2f(0.5, 0.35), 0.08);
  color += vec3f(1.1, 2.0, 4.2) * panel(d, normalize(vec3f(0.25, 0.22, -0.95)), up, vec2f(0.7, 0.06), 0.03);
  color += vec3f(7.0, 3.2, 1.2) * panel(d, normalize(vec3f(-0.9, 0.12, -0.35)), up, vec2f(0.14, 0.2), 0.04);
  return color;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = shEquirectDirection(uv);
  let a = sin(studio.time * 0.2) * 0.9;
  let turned = vec3f(cos(a) * d.x + sin(a) * d.z, d.y, -sin(a) * d.x + cos(a) * d.z);
  return vec4f(studioRadiance(turned), 1.0);
}
