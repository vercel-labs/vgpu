// Rays against the bodies, wherever the physics has them right now.
import { Ray, raySphere, rayInverseDirection } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { RefitBvhNode, refitBvhStart, refitBvhVisit, REFIT_BVH_INNER } from "../../refit-bvh/refit-bvh.wgsl";
import { Body, PINE, rotate, unrotate } from "./shared.wgsl";

/** The closest body along a ray, or 0, which is the ground and not in the tree. */
export struct Hit { t: f32, body: u32 }

/** Distance to a body, or -1. Stones touch, so a ray that starts just inside one ignores it. */
fn meet(b: Body, ray: Ray, far: f32) -> f32 {
  if (b.round > 0.0) {
    let hit = raySphere(Ray(ray.origin, 0.0, ray.direction, far), b.at, b.round);
    return select(-1.0, hit.t, hit.hit);
  }
  var half = b.half;
  if (b.material == PINE) { half *= vec3f(0.28, 0.9, 0.28); } // only the trunk: branches let light through
  if (b.bevel > 0.09) { half -= 0.55 * b.bevel; } // a boulder is worn well inside its box
  let o = unrotate(b.turn, ray.origin - b.at);
  let d = unrotate(b.turn, ray.direction);
  let inverse = rayInverseDirection(d);
  let middle = -o * inverse;
  let reach = abs(inverse) * half;
  let enter = middle - reach;
  let leave = middle + reach;
  var near = max(enter.x, max(enter.y, enter.z));
  var exit = min(leave.x, min(leave.y, leave.z));
  if (b.round < 0.0) { // the leaning face of a stone in an arch
    let front = (half.z + b.round * (o.y + half.y) - o.z) / (d.z - b.round * d.y);
    if (d.z - b.round * d.y < 0.0) { near = max(near, front); } else { exit = min(exit, front); }
  }
  if (near > exit || exit < 0.07 || near > far) { return -1.0; }
  return max(near, 0.0);
}

/** Whether anything but the body `except` is in the way. */
export fn occluded(nodes: ptr<storage, array<RefitBvhNode>, read>, order: ptr<storage, array<u32>, read>, bodies: ptr<storage, array<Body>, read>,
  origin: vec3f, direction: vec3f, far: f32, except: u32) -> bool {
  let ray = Ray(origin, 0.0, direction, far);
  var walk = refitBvhStart(ray, arrayLength(nodes));
  while (!walk.done) {
    let near = refitBvhVisit(&walk, (*nodes)[walk.node]);
    if (walk.first == REFIT_BVH_INNER) { continue; }
    for (var c = 0u; c < 4u; c++) {
      if (near[c] > far) { continue; }
      let item = (*order)[walk.first + c];
      if (item != except && meet((*bodies)[item], ray, far) >= 0.0) { return true; }
    }
  }
  return false;
}

export fn closest(nodes: ptr<storage, array<RefitBvhNode>, read>, order: ptr<storage, array<u32>, read>, bodies: ptr<storage, array<Body>, read>,
  origin: vec3f, direction: vec3f, far: f32) -> Hit {
  let ray = Ray(origin, 0.0, direction, far);
  var walk = refitBvhStart(ray, arrayLength(nodes));
  var body = 0u;
  while (!walk.done) {
    let near = refitBvhVisit(&walk, (*nodes)[walk.node]);
    if (walk.first == REFIT_BVH_INNER) { continue; }
    for (var c = 0u; c < 4u; c++) {
      if (near[c] > walk.tMax) { continue; }
      let item = (*order)[walk.first + c];
      let t = meet((*bodies)[item], ray, walk.tMax);
      if (t >= 0.0) {
        walk.tMax = t;
        body = item;
      }
    }
  }
  return Hit(walk.tMax, body);
}

export fn normalAt(b: Body, p: vec3f) -> vec3f {
  if (b.round > 0.0) { return normalize(p - b.at); }
  let o = unrotate(b.turn, p - b.at);
  var d = abs(o) - b.half;
  if (b.round < 0.0 && o.z > 0.0) { d.z -= b.round * (o.y + b.half.y); }
  var n = vec3f(0.0);
  if (d.x > d.y && d.x > d.z) { n.x = sign(o.x); }
  else if (d.y > d.z) { n.y = sign(o.y); }
  else { n = normalize(vec3f(0.0, select(0.0, -b.round, o.z > 0.0), sign(o.z))); }
  return rotate(b.turn, n);
}
