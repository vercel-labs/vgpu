import { Ray, rayAt } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { RefitBvhBounds, RefitBvhNode, refitBvhBoxBounds, refitBvhStart, refitBvhVisit, REFIT_BVH_INNER } from "./refit-bvh.wgsl";

struct Shape { center: vec3f, radius: f32, half: vec3f, absent: f32, turn: vec4f }
@group(0) @binding(0) var<storage, read> shapes: array<Shape>;
@group(0) @binding(1) var<storage, read_write> bounds: array<RefitBvhBounds>;
@compute @workgroup_size(64) fn bound(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&shapes)) { return; }
  let s = shapes[id.x];
  var box = refitBvhBoxBounds(s.center, s.half, s.turn);
  if (s.radius > 0.0) { box = RefitBvhBounds(s.center - s.radius, s.center + s.radius); }
  // One axis is enough to be absent.
  if (s.absent > 0.0) { box.max[id.x % 3u] = box.min[id.x % 3u] - 1.0; }
  bounds[id.x] = box;
}

@group(1) @binding(0) var<storage, read> nodes: array<RefitBvhNode>;
@group(1) @binding(1) var<storage, read> order: array<u32>;
@group(1) @binding(2) var<storage, read> rays: array<Ray>;
@group(1) @binding(3) var<storage, read_write> hits: array<vec4u>;

fn unturn(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) - q.w * v); }
fn meet(s: Shape, ray: Ray, tMax: f32) -> f32 {
  let o = ray.origin - s.center;
  if (s.radius > 0.0) {
    let a = dot(ray.direction, ray.direction);
    let b = dot(o, ray.direction) / a;
    let away = o - b * ray.direction;
    let h = (s.radius * s.radius - dot(away, away)) / a;
    if (h < 0.0) { return -1.0; }
    let t = max(ray.tMin, -b - sqrt(h));
    return select(-1.0, t, t <= min(tMax, -b + sqrt(h)));
  }
  let p = unturn(s.turn, o);
  let d = unturn(s.turn, ray.direction);
  // A ray along two faces stays between them for ever, or never is.
  let along = d == vec3f(0.0);
  if (any(along & (abs(p) > s.half))) { return -1.0; }
  let inverse = 1.0 / select(d, vec3f(1.0), along);
  let a = select((-s.half - p) * inverse, vec3f(-1e30), along);
  let b = select((s.half - p) * inverse, vec3f(1e30), along);
  let t0 = max(ray.tMin, max(min(a.x, b.x), max(min(a.y, b.y), min(a.z, b.z))));
  let t1 = min(tMax, min(max(a.x, b.x), min(max(a.y, b.y), max(a.z, b.z))));
  return select(-1.0, t0, t0 <= t1);
}

// Per ray: the closest item, its distance, whether a walk that stops at the first hit finds one, and the nodes visited.
@compute @workgroup_size(64) fn trace(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&rays)) { return; }
  let ray = rays[id.x];
  var result = vec4u(0xffffffffu, bitcast<u32>(ray.tMax), 0u, 0u);
  for (var pass_ = 0u; pass_ < 2u; pass_++) {
    var walk = refitBvhStart(ray, arrayLength(&nodes));
    while (!walk.done) {
      let near = refitBvhVisit(&walk, nodes[walk.node]);
      if (pass_ == 0u) { result.w++; }
      if (walk.first == REFIT_BVH_INNER) { continue; }
      for (var c = 0u; c < 4u; c++) {
        if (near[c] > walk.tMax) { continue; }
        let item = order[walk.first + c];
        let t = meet(shapes[item], ray, walk.tMax);
        if (t < 0.0) { continue; }
        if (pass_ == 1u) { result.z = 1u; walk.done = true; break; }
        walk.tMax = t;
        result.x = item;
        result.y = bitcast<u32>(t);
      }
    }
  }
  hits[id.x] = result;
}
