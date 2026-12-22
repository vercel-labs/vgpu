import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle } from "../sah-bvh/types.wgsl";
import { SahBvhState, sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../sah-bvh/sah-bvh.wgsl";

// Storage records. Node escape indices and leaf ranges stay local to their mesh.
export struct InstancedBvhRecord {
  inverse: mat4x4f,
  instanceId: u32, meshId: u32, nodeBase: u32, nodeCount: u32,
  triangleBase: u32,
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
    if (h.id != 0xffffffffu && (h.t < s.best.t || s.instanceId < s.best.instanceId)) {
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

export fn instancedBvhNodeStep(state: InstancedBvhState, node: SahBvhNode) -> InstancedBvhState {
  var s = state;
  if (s.inMesh) { s.mesh = sahBvhStep(s.mesh, node); }
  else { s.top = sahBvhStep(s.top, node); }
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
  let o = (record.inverse * vec4f(r.origin, 1.)).xyz;
  let d = (record.inverse * vec4f(r.direction, 0.)).xyz;
  s.mesh = sahBvhStart(Ray(o, r.tMin, d, r.tMax), record.nodeCount, s.top.stopEarly);
  return instancedBvhAdvance(s);
}

export fn instancedBvhTriangleStep(state: InstancedBvhState, tri: InstancedBvhTriangle) -> InstancedBvhState {
  var s = state;
  s.mesh = sahBvhTriangleStep(s.mesh, tri.id, SahBvhTriangle(tri.a, tri.b, tri.c));
  return instancedBvhAdvance(s);
}
