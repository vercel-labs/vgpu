// What the campfire's passes share: the camera, the props that cast shadows, and light from the fire.
import { VolumeLamp } from "../../volume-lighting/volume-lighting.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";

export struct Camera {
  eye: vec3f, focal: f32,
  right: vec3f, aspect: f32,
  up: vec3f, near: f32,
  forward: vec3f, time: f32,
  // The output in pixels, and the size of the fire's own picture relative to it.
  size: vec2f, fireScale: f32, pad: f32,
}
export struct Log { a: vec3f, radius: f32, b: vec3f, pad: f32 }
export struct Stone { center: vec3f, pad0: f32, size: vec3f, pad1: f32 }
export struct Props { logs: array<Log, 8>, stones: array<Stone, 24>, stoneCount: u32, pad0: u32, pad1: u32, pad2: u32 }

const SHADE_NEAR = 0.3;
const SHADE_FAR = 9.0;
export const GLOW_REFERENCE = 1500.0;
export const MOON_DIRECTION = vec3f(-0.43, 0.68, -0.594);
export const MOON = vec3f(0.030, 0.052, 0.105);
export const SKY_LIGHT = vec3f(0.0075, 0.0125, 0.026);

export fn project(camera: Camera, world: vec3f) -> vec4f {
  let d = world - camera.eye;
  let depth = dot(d, camera.forward);
  return vec4f(dot(d, camera.right) * camera.focal / camera.aspect, dot(d, camera.up) * camera.focal, depth - camera.near, depth);
}
export fn axialDepth(camera: Camera, world: vec3f) -> f32 { return dot(world - camera.eye, camera.forward); }

// Night air between the eye and a surface.
export fn haze(colour: vec3f, distance: f32) -> vec3f {
  return mix(vec3f(0.0085, 0.015, 0.032), colour, exp(-0.045 * max(distance - 2.5, 0.0)));
}

// Level around the fire, a shallow pit inside the ring, rolling towards the trees.
export fn groundHeight(p: vec2f) -> f32 {
  let r = length(p);
  let rough = 0.030 * simplexNoise2(p * 1.1, 41u) + 0.010 * simplexNoise2(p * 4.3, 42u);
  let far = 0.35 * simplexNoise2(p * 0.16, 43u) + 0.02 * r;
  return rough * smoothstep(0.35, 1.2, r) - 0.012 * (1.0 - smoothstep(0.2, 0.5, r)) + far * smoothstep(3.0, 11.0, r);
}

// Share of a ball light hidden by something of half-width r whose edge passes `gap` from the line to its
// centre, where the light looks `soft` wide.
fn blocked(gap: f32, r: f32, soft: f32) -> f32 {
  return (1.0 - smoothstep(r - soft, r + soft, gap)) * min(1.0, r / soft);
}

// Shadows on the ground fan out from the fire, so they are kept by bearing and distance.
export fn shadeUv(p: vec2f) -> vec2f {
  return vec2f(atan2(p.y, p.x) / 6.283185307, sqrt(clamp((length(p) - SHADE_NEAR) / (SHADE_FAR - SHADE_NEAR), 0.0, 1.0)));
}
export fn shadePoint(uv: vec2f) -> vec2f {
  let w = uv.x * 6.283185307;
  return (SHADE_NEAR + (SHADE_FAR - SHADE_NEAR) * uv.y * uv.y) * vec2f(cos(w), sin(w));
}

// How much of a lamp a log leaves in view. Take one log at a time: handing the whole list to a function
// copies it for every pixel.
export fn seenPastLog(world: vec3f, lamp: VolumeLamp, log: Log) -> f32 {
  let to = lamp.position - world;
  let to2 = dot(to, to);
  // Closest points of two segments: world..lamp (t) and a..b (s).
  let axis = log.b - log.a;
  let r = world - log.a;
  let e = dot(axis, axis);
  let f = dot(axis, r);
  let c = dot(to, r);
  let b = dot(to, axis);
  var t = clamp((b * f - c * e) / max(to2 * e - b * b, 1e-6), 0.0, 1.0);
  let s = clamp((b * t + f) / e, 0.0, 1.0);
  t = clamp((b * s - c) / to2, 0.0, 1.0);
  let gap = length(world + to * t - log.a - axis * s);
  return 1.0 - blocked(gap, log.radius, 0.7 * lamp.radius * t + 0.006);
}
export fn seenPastStone(world: vec3f, lamp: VolumeLamp, stone: Stone) -> f32 {
  // In the stone's own proportions it is a ball.
  let start = (world - stone.center) / stone.size;
  let ray = (lamp.position - world) / stone.size;
  let t = clamp(-dot(start, ray) / dot(ray, ray), 0.0, 1.0);
  return 1.0 - blocked(length(start + ray * t), 0.93, (0.7 * lamp.radius * t + 0.006) / min(stone.size.x, stone.size.z));
}
