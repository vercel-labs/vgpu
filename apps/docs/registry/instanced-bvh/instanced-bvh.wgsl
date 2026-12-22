import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle } from "../sah-bvh/types.wgsl";
import { SahBvhState, sahBvhStart, sahBvhTriangleStep } from "../sah-bvh/sah-bvh.wgsl";

// Storage records. Node escape indices and leaf ranges stay local to their mesh.
// inverse is the f32 world-to-mesh map; inverse[3].xyz is the rounded high part of its
// translation and (lx, ly, lz) the low part that f32 dropped.
export struct InstancedBvhRecord {
  inverse: mat4x4f,
  instanceId: u32, meshId: u32, nodeBase: u32, nodeCount: u32,
  triangleBase: u32, lx: f32, ly: f32, lz: f32,
}
export struct InstancedBvhTriangle { a: vec3f, id: u32, b: vec3f, c: vec3f }
export struct InstancedBvhHit {
  t: f32, u: f32, v: f32, instanceId: u32, meshId: u32, triangleId: u32,
}

// The entry owns storage. Supply one record at index on each iteration, until done.
export struct InstancedBvhState {
  top: SahBvhState, mesh: SahBvhState,
  best: InstancedBvhHit,
  instanceId: u32, meshId: u32, nodeBase: u32, triangleBase: u32,
  index: u32, inMesh: bool, needsTriangle: bool, needsInstance: bool, done: bool,
}

export fn instancedBvhStart(ray: Ray, count: u32, stopEarly: bool) -> InstancedBvhState {
  var s: InstancedBvhState;
  s.top = sahBvhStart(ray, count, stopEarly);
  s.best = InstancedBvhHit(ray.tMax, 0., 0., 0xffffffffu, 0xffffffffu, 0xffffffffu);
  s.done = s.top.done;
  return s;
}

fn instancedBvhAdvance(state: InstancedBvhState) -> InstancedBvhState {
  var s = state;
  if (s.inMesh && s.mesh.done) {
    let h = s.mesh.best;
    // Each instance occurs in exactly one leaf. The mesh step already broke triangle ties.
    let winsTie = h.t == s.best.t && s.instanceId < s.best.instanceId;
    if (h.id != 0xffffffffu && (h.t < s.best.t || winsTie)) {
      s.best = InstancedBvhHit(h.t, h.u, h.v, s.instanceId, s.meshId, h.id);
      s.top.segment.tMax = h.t;
      s.top.best.t = h.t;
      s.top.done = s.top.done || s.top.stopEarly;
    }
    s.inMesh = false;
  }
  s.needsTriangle = s.inMesh && s.mesh.first < s.mesh.end;
  s.needsInstance = !s.inMesh && s.top.first < s.top.end;
  s.done = !s.inMesh && s.top.done;
  if (s.inMesh) {
    s.index = select(s.nodeBase + s.mesh.node, s.triangleBase + s.mesh.first, s.needsTriangle);
  } else {
    s.index = select(s.top.node, s.top.first, s.needsInstance);
  }
  return s;
}

// The single-mesh step uses a finite reciprocal for stationary axes. At large
// t that would shorten our interval. Parallel slabs only test containment.
fn instancedBvhVisit(state: SahBvhState, node: SahBvhNode) -> SahBvhState {
  var s = state;
  let pad = max(vec3f(1.), max(abs(node.lo), abs(node.hi))) * 5e-7;
  let lo = node.lo - pad - s.segment.origin;
  let hi = node.hi + pad - s.segment.origin;
  let parallel = s.segment.direction == vec3f(0.);
  let outside = any(parallel & ((lo > vec3f(0.)) | (hi < vec3f(0.))));
  let inv = select(s.inverse, vec3f(0.), parallel);
  let a = lo * inv;
  let b = hi * inv;
  let near = max(vec3f(s.segment.tMin), select(min(a,b), vec3f(s.segment.tMin), parallel));
  let far = min(vec3f(s.best.t), select(max(a,b), vec3f(s.best.t), parallel));
  let hit = !outside && max(near.x, max(near.y, near.z)) <= min(far.x, min(far.y, far.z));
  s.node++;
  if (node.end == 0u && !hit) { s.node = node.first; }
  if (node.end != 0u && hit) { s.first = node.first; s.end = node.end; }
  s.done = s.node >= s.count && s.first == s.end;
  return s;
}

// Error-free transformations return a rounded result and its exact rounding error. Drivers may
// simplify floating-point algebra (Metal folds a plain TwoSum error to zero), so each rounded
// step passes through keep: OR-ing in a zero the compiler cannot see makes the value opaque.
fn instancedBvhKeep(x: f32, zero: u32) -> f32 {
  return bitcast<f32>(bitcast<u32>(x) | zero);
}

// Clearing the low 12 mantissa bits splits a factor into halves of at most 12 significant
// bits, whose pairwise products are exact; summed largest first, every partial sum is exact.
fn instancedBvhTwoProduct(a: f32, b: f32, zero: u32) -> vec2f {
  let p = instancedBvhKeep(a * b, zero);
  let ah = bitcast<f32>(bitcast<u32>(a) & 0xfffff000u);
  let bh = bitcast<f32>(bitcast<u32>(b) & 0xfffff000u);
  let al = instancedBvhKeep(a - ah, zero);
  let bl = instancedBvhKeep(b - bh, zero);
  let e1 = instancedBvhKeep(ah * bh - p, zero);
  let e2 = instancedBvhKeep(e1 + ah * bl, zero);
  let e3 = instancedBvhKeep(e2 + al * bh, zero);
  return vec2f(p, e3 + al * bl);
}

fn instancedBvhTwoSum(a: f32, b: f32, zero: u32) -> vec2f {
  let s = instancedBvhKeep(a + b, zero);
  let bb = instancedBvhKeep(s - a, zero);
  let ea = instancedBvhKeep(a - instancedBvhKeep(s - bb, zero), zero);
  let eb = instancedBvhKeep(b - bb, zero);
  return vec2f(s, ea + eb);
}

// row · p + c, where c = c.x + c.y. At large coordinates the products and c nearly cancel,
// so carry every rounding error and add them once at the end: the result is as accurate as
// a dot product in twice f32 precision, then rounded.
fn instancedBvhDot(row: vec3f, p: vec3f, c: vec2f, zero: u32) -> f32 {
  var sum = c.x;
  var error = c.y;
  for (var i = 0; i < 3; i++) {
    let product = instancedBvhTwoProduct(row[i], p[i], zero);
    let next = instancedBvhTwoSum(sum, product.x, zero);
    sum = next.x;
    error += next.y + product.y;
  }
  return sum + error;
}

export fn instancedBvhNodeStep(state: InstancedBvhState, node: SahBvhNode) -> InstancedBvhState {
  var s = state;
  if (s.inMesh) { s.mesh = instancedBvhVisit(s.mesh, node); }
  else { s.top = instancedBvhVisit(s.top, node); }
  return instancedBvhAdvance(s);
}

export fn instancedBvhInstanceStep(state: InstancedBvhState, record: InstancedBvhRecord) -> InstancedBvhState {
  var s = state;
  s.top.first = s.top.end;
  s.top.done = s.top.node >= s.top.count;
  s.inMesh = true;
  s.instanceId = record.instanceId;
  s.meshId = record.meshId;
  s.nodeBase = record.nodeBase;
  s.triangleBase = record.triangleBase;
  let r = s.top.segment;
  // Normalising d would change t, including both clipping endpoints.
  let m = record.inverse;
  // The origin maps through the complete inverse, B p + c, with no forward translation.
  let rows = transpose(mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz));
  let zero = bitcast<u32>(m[0].w); // The affine row (0, 0, 0, 1) of every packed inverse.
  let o = vec3f(
    instancedBvhDot(rows[0], r.origin, vec2f(m[3].x, record.lx), zero),
    instancedBvhDot(rows[1], r.origin, vec2f(m[3].y, record.ly), zero),
    instancedBvhDot(rows[2], r.origin, vec2f(m[3].z, record.lz), zero),
  );
  let d = (m * vec4f(r.direction, 0.)).xyz;
  s.mesh = sahBvhStart(Ray(o, r.tMin, d, r.tMax), record.nodeCount, s.top.stopEarly);
  return instancedBvhAdvance(s);
}

export fn instancedBvhTriangleStep(state: InstancedBvhState, tri: InstancedBvhTriangle) -> InstancedBvhState {
  var s = state;
  s.mesh = sahBvhTriangleStep(s.mesh, tri.id, SahBvhTriangle(tri.a, tri.b, tri.c));
  return instancedBvhAdvance(s);
}
