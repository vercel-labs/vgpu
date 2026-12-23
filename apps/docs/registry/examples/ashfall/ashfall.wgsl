// What the volcano's passes share: the camera, the land's height, and how its ash looks.
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";

export struct Camera {
  eye: vec3f, focal: f32,
  right: vec3f, aspect: f32,
  up: vec3f, near: f32,
  forward: vec3f, time: f32,
  // The output in pixels, and the size of the plume's own picture relative to it.
  size: vec2f, plumeScale: f32, pad: f32,
}
// Metres across the eroded square, and across the ridges round it.
export const LAND = 6144.0;
export const FAR = 60000.0;
// Smoke in a full cell of the recording, and the optical depth its shade falls by e over.
export const ASH_FULL = 2.6;
export const SHADE_FALL = 5.0;
export const ASH_EXTINCTION = 0.055;
export const ASH_ALBEDO = vec3f(0.40, 0.365, 0.335);

export fn project(camera: Camera, world: vec3f) -> vec4f {
  let d = world - camera.eye;
  let depth = dot(d, camera.forward);
  return vec4f(dot(d, camera.right) * camera.focal / camera.aspect, dot(d, camera.up) * camera.focal, depth - camera.near, depth);
}
export fn viewRay(camera: Camera, at: vec2f) -> vec3f {
  let uv = (at / camera.size * 2.0 - 1.0) * vec2f(camera.aspect, -1.0) / camera.focal;
  return camera.forward + camera.right * uv.x + camera.up * uv.y;
}
// Ridges past the edge of the eroded square, higher the further they are.
export fn farLand(p: vec2f) -> f32 {
  var q = p / 5200.0;
  var h = 0.0;
  var amp = 1.0;
  for (var i = 0u; i < 5u; i++) {
    // Rounded ridges: a soft corner where the noise changes sign.
    let n = simplexNoise2(q, 90u + i);
    h += amp * (1.0 - 2.0 * sqrt(n * n + 0.006));
    q = mat2x2f(1.62, 1.18, -1.18, 1.62) * q;
    amp *= 0.46;
  }
  let away = smoothstep(2500.0, 16000.0, length(p));
  return 120.0 + (130.0 + 300.0 * away) * max(h + 0.25, 0.0) * (0.55 + 0.6 * simplexNoise2(p / 14000.0, 97u) + 0.3);
}
// Height of the ground (x), its water, fresh deposit and outflow: the eroded square, easing into the ridges.
export fn landHeight(land: texture_2d<f32>, ridges: texture_2d<f32>, linear: sampler, p: vec2f) -> vec4f {
  let here = textureSampleLevel(land, linear, p / LAND + 0.5, 0.0);
  let edge = max(abs(p.x), abs(p.y)) / (0.5 * LAND);
  let blend = smoothstep(0.62, 0.96, edge);
  if (blend <= 0.0) { return here; }
  return vec4f(mix(here.x, textureSampleLevel(ridges, linear, p / FAR + 0.5, 0.0).x, blend), here.yzw * (1.0 - blend));
}
// Rock hot enough to glow near the vent, from its temperature above the air (K) and how much of it there is.
export fn ashGlow(kelvin: f32, smoke: f32) -> vec3f {
  if (kelvin < 640.0) { return vec3f(0.0); }
  return blackbodyColor(kelvin + 440.0, 1500.0) * min(smoke, 1.2) * 0.55 * smoothstep(640.0, 900.0, kelvin);
}
// Low cloud lying in the valleys: share of light lost between the eye and a point, and none above it.
export fn valleyMist(eye: vec3f, world: vec3f, billow: f32) -> f32 {
  let top = 330.0 + 130.0 * billow;
  let thick = 0.0016 * (1.0 + 0.7 * billow);
  let fall = 95.0;
  let ray = world - eye;
  let a = exp(-(eye.y - top) / fall);
  let b = exp(-(world.y - top) / fall);
  let slope = ray.y / fall;
  let mean = select((min(a, 40.0) - min(b, 40.0)) / slope, a, abs(slope) < 1e-3);
  return 1.0 - exp(-thick * length(ray) * max(mean, 0.0));
}
