// The picture of `ray-primitive-intersections`'s page and card, in linear sRGB (the present pass encodes
// it): a small scene traced with nothing but the item's four tests. A camera ray per pixel finds the
// nearest of a checkered floor (`rayPlane`), two spheres (`raySphere`), a box (`rayAabb`) and a
// tetrahedron of four triangles (`rayTriangle`, coloured by its barycentric weights u, v, 1 - u - v); a
// shadow ray towards the sun, with tMax = infinity and tMin a small offset, darkens what it blocks.
// The camera circles the scene with time.
import { orbitEye } from "../../page-support/orbit.wgsl";
import { Ray, RayHit, rayAabb, rayAt, rayPlane, raySphere, rayTriangle } from "../ray-primitive-intersections.wgsl";

struct Scene {
  size: vec2f,
  time: f32,
  _pad: f32,
  // The page's orbit offset (yaw, pitch, zoom); (0, 0, 1) on the card.
  orbit: vec3f,
}

@group(0) @binding(0) var<uniform> scene: Scene;

const SUN: vec3f = vec3f(0.48, 0.78, 0.4);
const BOX_MIN: vec3f = vec3f(0.55, 0.0, -1.35);
const BOX_MAX: vec3f = vec3f(1.45, 0.9, -0.45);
const FAR: f32 = 1e30;

struct Surface { t: f32, normal: vec3f, albedo: vec3f, hit: bool }

fn tetra(i: u32) -> array<vec3f, 3> {
  let p0 = vec3f(-1.55, 0.0, -0.85);
  let p1 = vec3f(-0.55, 0.0, -1.15);
  let p2 = vec3f(-1.15, 0.0, 0.15);
  let p3 = vec3f(-1.1, 1.25, -0.6);
  switch i {
    case 0u: { return array<vec3f, 3>(p0, p1, p3); }
    case 1u: { return array<vec3f, 3>(p1, p2, p3); }
    case 2u: { return array<vec3f, 3>(p2, p0, p3); }
    default: { return array<vec3f, 3>(p0, p2, p1); }
  }
}

fn sphereCenter(i: u32) -> vec4f {
  // xyz centre, w radius.
  return select(vec4f(0.15, 0.62, 0.55, 0.62), vec4f(1.25, 0.32, 0.75, 0.32), i == 1u);
}

fn nearest(ray: Ray) -> Surface {
  var best = Surface(ray.tMax, vec3f(0.0, 1.0, 0.0), vec3f(0.0), false);
  var r = ray;
  let ground = rayPlane(r, vec3f(0.0, 1.0, 0.0), 0.0);
  if (ground.hit) {
    let p = rayAt(r, ground.t);
    let check = (i32(floor(p.x * 2.0)) + i32(floor(p.z * 2.0))) & 1;
    let fade = exp(-0.06 * dot(p.xz, p.xz));
    best = Surface(ground.t, vec3f(0.0, 1.0, 0.0), mix(vec3f(0.18), select(vec3f(0.62, 0.6, 0.56), vec3f(0.08, 0.085, 0.1), check == 1), fade), true);
    r.tMax = ground.t;
  }
  for (var i = 0u; i < 2u; i++) {
    let s = sphereCenter(i);
    let h = raySphere(r, s.xyz, s.w);
    if (h.hit) {
      let n = (rayAt(r, h.t) - s.xyz) / s.w;
      best = Surface(h.t, n, select(vec3f(0.9, 0.36, 0.12), vec3f(0.2, 0.55, 0.95), i == 1u), true);
      r.tMax = h.t;
    }
  }
  let range = rayAabb(r, BOX_MIN, BOX_MAX);
  if (range.x <= range.y) {
    let p = rayAt(r, range.x);
    let c = (BOX_MIN + BOX_MAX) * 0.5;
    let q = (p - c) / (BOX_MAX - BOX_MIN);
    let a = abs(q);
    let n = select(select(vec3f(0.0, 0.0, sign(q.z)), vec3f(0.0, sign(q.y), 0.0), a.y >= a.z), vec3f(sign(q.x), 0.0, 0.0), a.x >= a.y && a.x >= a.z);
    best = Surface(range.x, n, vec3f(0.85, 0.82, 0.75), true);
    r.tMax = range.x;
  }
  for (var i = 0u; i < 4u; i++) {
    let v = tetra(i);
    let h = rayTriangle(r, v[0], v[1], v[2]);
    if (h.hit) {
      var n = normalize(cross(v[1] - v[0], v[2] - v[0]));
      n = select(n, -n, dot(n, r.direction) > 0.0);
      // The barycentric weights as a colour: a at red, b at green, c at blue.
      best = Surface(h.t, n, vec3f(1.0 - h.u - h.v, h.u, h.v) * 0.9 + 0.05, true);
      r.tMax = h.t;
    }
  }
  return best;
}

fn sky(direction: vec3f) -> vec3f {
  let up = saturate(direction.y);
  return mix(vec3f(0.42, 0.47, 0.56), vec3f(0.08, 0.16, 0.34), sqrt(up));
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let angle = -0.55 + scene.time * 0.15;
  let focus = vec3f(0.0, 0.45, -0.25);
  let eye = orbitEye(vec3f(4.2 * sin(angle), 2.3, 4.2 * cos(angle) - 0.2), focus, scene.orbit);
  let forward = normalize(focus - eye);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  let ndc = (frag.xy - 0.5 * scene.size) / scene.size.y * vec2f(1.0, -1.0);
  let direction = normalize(forward + 0.95 * (ndc.x * right + ndc.y * up));
  let hit = nearest(Ray(eye, 0.0, direction, FAR));
  if (!hit.hit) {
    return vec4f(1.0 - exp(-1.4 * sky(direction)), 1.0);
  }
  let p = eye + hit.t * direction;
  let sun = normalize(SUN);
  let blocked = nearest(Ray(p + hit.normal * 1e-3, 1e-4, sun, FAR)).hit;
  let direct = select(saturate(dot(hit.normal, sun)), 0.0, blocked) * vec3f(1.0, 0.93, 0.8) * 1.5;
  let ambient = sky(hit.normal) * (0.22 + 0.1 * hit.normal.y);
  let color = hit.albedo * (direct + ambient);
  let haze = 1.0 - exp(-0.012 * hit.t * hit.t);
  // Soft tone curve so lit faces do not clip.
  return vec4f(1.0 - exp(-1.4 * mix(color, sky(direction), haze)), 1.0);
}
