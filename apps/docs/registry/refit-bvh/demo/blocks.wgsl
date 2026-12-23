import { Ray, raySphere, rayInverseDirection } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { orbitEye } from "../../page-support/orbit.wgsl";
import { RefitBvhNode, refitBvhStart, refitBvhVisit, REFIT_BVH_INNER } from "../refit-bvh.wgsl";

struct Block { center: vec3f, shade: f32, half: vec3f, turn: vec4f }
struct Camera { size: vec2f, samples: f32, orbit: vec3f }
struct Hit { t: f32, normal: vec3f, color: vec3f, mirror: bool }
@group(0) @binding(0) var<storage, read> nodes: array<RefitBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> blocks: array<Block>;
@group(0) @binding(3) var<uniform> camera: Camera;

const BALL = vec3f(0.0, 2.35, 0.0);
const SUN = vec3f(-0.48, 0.80, 0.36);

fn turned(q: vec4f, v: vec3f, w: f32) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + w * q.w * v); }

/** The distance to a block, or -1. */
fn meet(b: Block, ray: Ray, tMax: f32) -> f32 {
  let inverse = rayInverseDirection(turned(b.turn, ray.direction, -1.0));
  let middle = -turned(b.turn, ray.origin - b.center, -1.0) * inverse;
  let reach = abs(inverse) * b.half;
  let near = max(middle.x - reach.x, max(middle.y - reach.y, middle.z - reach.z));
  let far = min(middle.x + reach.x, min(middle.y + reach.y, middle.z + reach.z));
  return select(-1.0, near, near <= far && near > ray.tMin && near < tMax);
}

fn blocked(ray: Ray) -> bool {
  if (raySphere(ray, BALL, 1.0).hit) { return true; }
  var walk = refitBvhStart(ray, arrayLength(&nodes));
  while (!walk.done) {
    let near = refitBvhVisit(&walk, nodes[walk.node]);
    if (walk.first == REFIT_BVH_INNER) { continue; }
    for (var c = 0u; c < 4u; c++) {
      if (near[c] <= walk.tMax && meet(blocks[order[walk.first + c]], ray, walk.tMax) > 0.0) { return true; }
    }
  }
  return false;
}

fn closest(ray: Ray) -> Hit {
  var hit = Hit(ray.tMax, vec3f(0.0), vec3f(0.0), false);
  if (ray.direction.y < 0.0) { hit = Hit(-ray.origin.y / ray.direction.y, vec3f(0.0, 1.0, 0.0), vec3f(0.62, 0.60, 0.57), false); }
  let ball = raySphere(ray, BALL, 1.0);
  if (ball.hit && ball.t < hit.t) { hit = Hit(ball.t, ray.origin + ball.t * ray.direction - BALL, vec3f(1.0), true); }
  var walk = refitBvhStart(Ray(ray.origin, ray.tMin, ray.direction, hit.t), arrayLength(&nodes));
  var found = 0xffffffffu;
  while (!walk.done) {
    let near = refitBvhVisit(&walk, nodes[walk.node]);
    if (walk.first == REFIT_BVH_INNER) { continue; }
    for (var c = 0u; c < 4u; c++) {
      if (near[c] > walk.tMax) { continue; }
      let item = order[walk.first + c];
      let t = meet(blocks[item], ray, walk.tMax);
      if (t > 0.0) {
        walk.tMax = t;
        found = item;
      }
    }
  }
  if (found == 0xffffffffu) { return hit; }
  let b = blocks[found];
  let p = turned(b.turn, ray.origin + walk.tMax * ray.direction - b.center, -1.0) / b.half;
  let a = abs(p);
  let n = select(select(vec3f(0.0, 0.0, sign(p.z)), vec3f(0.0, sign(p.y), 0.0), a.y > a.z), vec3f(sign(p.x), 0.0, 0.0), a.x > a.y && a.x > a.z);
  // Coral inside, cream outside, and one in nine is ink blue.
  let ink = fract(b.shade * 91.7) < 0.11;
  let color = select(mix(vec3f(0.78, 0.13, 0.055), vec3f(0.84, 0.62, 0.36), smoothstep(0.15, 0.85, b.shade)), vec3f(0.018, 0.045, 0.13), ink);
  return Hit(walk.tMax, turned(b.turn, n, 1.0), color, false);
}

fn sky(d: vec3f) -> vec3f { return mix(vec3f(0.62, 0.60, 0.57), vec3f(0.30, 0.42, 0.62), smoothstep(0.0, 0.8, d.y)); }

fn shade(ray: Ray, hit: Hit) -> vec3f {
  let far = sky(vec3f(ray.direction.x, max(ray.direction.y, 0.0), ray.direction.z));
  if (hit.t >= ray.tMax) { return far; }
  let p = ray.origin + hit.t * ray.direction;
  let facing = max(dot(hit.normal, SUN), 0.0);
  var light = mix(vec3f(0.20, 0.17, 0.15), vec3f(0.36, 0.43, 0.55), 0.5 + 0.5 * hit.normal.y);
  if (facing > 0.0 && !blocked(Ray(p + 1e-3 * hit.normal, 0.0, SUN, 40.0))) { light += vec3f(1.12, 0.98, 0.80) * facing; }
  return mix(hit.color * light, far, smoothstep(9.0, 26.0, length(p.xz)));
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let pivot = vec3f(0.0, 1.45, 0.0);
  // A tall window steps back until the disc fits.
  let origin = orbitEye(pivot + vec3f(5.2, 3.0, 9.9) * max(1.0, 1.35 * camera.size.y / camera.size.x), pivot, camera.orbit);
  let forward = normalize(pivot - origin);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  let up = cross(right, forward);
  var sum = vec3f(0.0);
  let n = u32(camera.samples);
  for (var i = 0u; i < n * n; i++) {
    let at = floor(frag.xy) + (vec2f(f32(i % n), f32(i / n)) + 0.5) / f32(n);
    let uv = (at - 0.5 * camera.size) / camera.size.y;
    var ray = Ray(origin, 0.0, normalize(1.72 * forward + uv.x * right - uv.y * up), 60.0);
    var hit = closest(ray);
    var tint = vec3f(1.0);
    if (hit.mirror && hit.t < ray.tMax) {
      let d = reflect(ray.direction, hit.normal);
      tint = mix(vec3f(0.86, 0.87, 0.90), vec3f(1.0), pow(1.0 - max(dot(d, hit.normal), 0.0), 5.0));
      ray = Ray(ray.origin + hit.t * ray.direction + 1e-3 * hit.normal, 0.0, d, 60.0);
      hit = closest(ray);
    }
    sum += tint * shade(ray, hit);
  }
  return vec4f(sum / f32(n * n), 1.0);
}
