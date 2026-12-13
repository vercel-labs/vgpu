import { Ray, rayInverseDirection, rayAabbSlabs, rayTriangle } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "./types.wgsl";

// Function-local state, not a storage layout. Only read the cursors; each step
// returns their replacements. No entry bindings or adapter imports are required.
export struct SahBvhState {
  segment: Ray,
  inverse: vec3f, count: u32,
  best: SahBvhHit,
  node: u32, first: u32, end: u32,
  stopEarly: bool, done: bool,
}

export fn sahBvhStart(ray: Ray, count: u32, stopEarly: bool) -> SahBvhState {
  let miss = SahBvhHit(ray.tMax, 0., 0., 0xffffffffu, 0u);
  return SahBvhState(ray, rayInverseDirection(ray.direction), count, miss, 0u, 0u, 0u, stopEarly, count == 0u);
}

// Consume tree[state.node] only when the pending triangle range is empty.
export fn sahBvhStep(state: SahBvhState, node: SahBvhNode) -> SahBvhState {
  if (state.done || state.first < state.end) { return state; }
  var s = state;
  s.best.steps++;
  let pad = max(vec3f(1.), max(abs(node.lo), abs(node.hi))) * 5e-7;
  let span = rayAabbSlabs(s.segment.origin, s.inverse, vec2f(s.segment.tMin, s.best.t), node.lo-pad, node.hi+pad);
  s.node++;
  if (node.end == 0u) {
    if (span.x > span.y) { s.node = node.first; }
  } else if (span.x <= span.y) {
    s.first = node.first;
    s.end = node.end;
  }
  // The last leaf still needs its triangles even after advancing beyond the tree.
  s.done = s.node >= s.count && s.first == s.end;
  return s;
}

// Supply the original ID at order[state.first] and its three vertices.
export fn sahBvhTriangleStep(state: SahBvhState, id: u32, tri: SahBvhTriangle) -> SahBvhState {
  if (state.done || state.first >= state.end) { return state; }
  var s = state;
  s.first++;
  let h = rayTriangle(s.segment, tri.a, tri.b, tri.c);
  if (h.hit && (h.t < s.best.t || id < s.best.id)) {
    s.best = SahBvhHit(h.t, h.u, h.v, id, s.best.steps);
    s.segment.tMax = h.t;
    if (s.stopEarly) { s.done = true; return s; }
  }
  s.done = s.node >= s.count && s.first == s.end;
  return s;
}
