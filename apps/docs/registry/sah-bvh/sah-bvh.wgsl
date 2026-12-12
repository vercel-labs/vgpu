import { Ray, rayInverseDirection, rayAabbSlabs, rayTriangle } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhHit } from "./types.wgsl";
import { sahBvhCount, sahBvhNode, sahBvhIndex, sahBvhTriangle } from "./access.wgsl";

// Caller hooks: sahBvhCount() -> u32, sahBvhNode(u32) -> SahBvhNode,
// sahBvhIndex(u32) -> u32 and sahBvhTriangle(u32) -> SahBvhTriangle.
export fn sahBvhTrace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var best = SahBvhHit(ray.tMax, 0., 0., 0xffffffffu, 0u);
  var segment = ray;
  let inv = rayInverseDirection(ray.direction);
  var i = 0u;
  let count = sahBvhCount();
  while (i < count) {
    let node = sahBvhNode(i);
    best.steps += 1u;
    // Pad flat faces and parallel slabs against f32 rounding at boundaries.
    let pad = max(vec3f(1.), max(abs(node.lo), abs(node.hi))) * 5e-7;
    let span = rayAabbSlabs(ray.origin, inv, vec2f(ray.tMin, best.t), node.lo - pad, node.hi + pad);
    i += 1u;
    if (span.x > span.y) {
      if (node.end == 0u) { i = node.first; }
      continue;
    }
    for (var j = node.first; j < node.end; j++) {
      let id = sahBvhIndex(j);
      let tri = sahBvhTriangle(id);
      let h = rayTriangle(segment, tri.a, tri.b, tri.c);
      if (h.hit && (h.t < best.t || id < best.id)) {
        best = SahBvhHit(h.t, h.u, h.v, id, best.steps);
        if (stopEarly) { return best; }
        segment.tMax = h.t;
      }
    }
  }
  return best;
}

export fn sahBvhClosestHit(ray: Ray) -> SahBvhHit { return sahBvhTrace(ray, false); }
export fn sahBvhAnyHit(ray: Ray) -> bool { return sahBvhTrace(ray, true).id != 0xffffffffu; }
