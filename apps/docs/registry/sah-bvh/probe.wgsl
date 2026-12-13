import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "./types.wgsl";
import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "./sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> rays: array<Ray>;
@group(0) @binding(4) var<storage, read_write> results: array<vec4f>;

fn trace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), stopEarly);
  while (!s.done) {
    if (s.first < s.end) {
      let id = order[s.first];
      s = sahBvhTriangleStep(s, id, triangles[id]);
    } else {
      s = sahBvhStep(s, nodes[s.node]);
    }
  }
  return s.best;
}

@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  let i = tid.x;
  if (i >= arrayLength(&rays)) { return; }
  let h = trace(rays[i], false);
  let shadow = trace(rays[i], true);
  results[2*i] = vec4f(h.t, h.u, h.v, f32(h.id + 1u));
  results[2*i+1] = vec4f(select(0., 1., shadow.id != 0xffffffffu), f32(h.steps), f32(shadow.steps), f32(shadow.id+1u));
}
