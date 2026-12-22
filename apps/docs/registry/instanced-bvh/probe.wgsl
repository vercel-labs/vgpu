import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode } from "../sah-bvh/types.wgsl";
import { InstancedBvhRecord, InstancedBvhTriangle, InstancedBvhHit, instancedBvhStart, instancedBvhNodeStep, instancedBvhInstanceStep, instancedBvhTriangleStep } from "./instanced-bvh.wgsl";

// A fused query: the caller's own entry binds the four tables and runs the loop,
// here writing both results of one ray in one invocation instead of two packed passes.
@group(0) @binding(0) var<storage, read> topNodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> instances: array<InstancedBvhRecord>;
@group(0) @binding(2) var<storage, read> meshNodes: array<SahBvhNode>;
@group(0) @binding(3) var<storage, read> triangles: array<InstancedBvhTriangle>;
@group(0) @binding(4) var<storage, read> rays: array<Ray>;
@group(0) @binding(5) var<storage, read_write> hits: array<InstancedBvhHit>;
@group(0) @binding(6) var<storage, read_write> blocked: array<u32>;

fn probeHit(ray: Ray, stopEarly: bool) -> InstancedBvhHit {
  var s = instancedBvhStart(ray, arrayLength(&topNodes), stopEarly);
  while (!s.done) {
    if (s.needsInstance) { s = instancedBvhInstanceStep(s, instances[s.index]); }
    else if (s.needsTriangle) { s = instancedBvhTriangleStep(s, triangles[s.index]); }
    else if (s.inMesh) { s = instancedBvhNodeStep(s, meshNodes[s.index]); }
    else { s = instancedBvhNodeStep(s, topNodes[s.index]); }
  }
  return s.best;
}

@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  let i = tid.x;
  if (i >= arrayLength(&rays)) { return; }
  hits[i] = probeHit(rays[i], false);
  blocked[i] = select(0u, 1u, probeHit(rays[i], true).instanceId != 0xffffffffu);
}
