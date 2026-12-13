import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { sahBvhClosestHit, sahBvhAnyHit, sahBvhTrace } from "./sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> rays: array<Ray>;
@group(0) @binding(4) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  let i = tid.x;
  if (i >= arrayLength(&rays)) { return; }
  let h = sahBvhClosestHit(rays[i]);
  let shadow = sahBvhTrace(rays[i], true);
  results[2*i] = vec4f(h.t, h.u, h.v, f32(h.id + 1u));
  results[2*i+1] = vec4f(select(0., 1., sahBvhAnyHit(rays[i])), f32(h.steps), f32(shadow.steps), f32(shadow.id+1u));
}
