import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode } from "../../sah-bvh/types.wgsl";
import { InstancedBvhRecord, InstancedBvhTriangle, instancedBvhStart, instancedBvhNodeStep, instancedBvhInstanceStep, instancedBvhTriangleStep } from "../instanced-bvh.wgsl";

struct Batch { count: u32, shadow: u32 }
@group(0) @binding(0) var<storage, read> topNodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> instances: array<InstancedBvhRecord>;
@group(0) @binding(2) var<storage, read> meshNodes: array<SahBvhNode>;
@group(0) @binding(3) var<storage, read> triangles: array<InstancedBvhTriangle>;
@group(0) @binding(4) var<storage, read> rays: array<Ray>;
@group(0) @binding(5) var<storage, read_write> results: array<u32>;
@group(0) @binding(6) var<uniform> batch: Batch;

@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) tid: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = tid.x + tid.y * (64u * groups.x);
  if (i >= batch.count) { return; }
  var s = instancedBvhStart(rays[i], arrayLength(&topNodes), batch.shadow != 0u);
  while (!s.done) {
    if (s.needsInstance) { s = instancedBvhInstanceStep(s, instances[s.index]); }
    else if (s.needsTriangle) { s = instancedBvhTriangleStep(s, triangles[s.index]); }
    else if (s.inMesh) { s = instancedBvhNodeStep(s, meshNodes[s.index]); }
    else { s = instancedBvhNodeStep(s, topNodes[s.index]); }
  }
  let h = s.best;
  if (batch.shadow != 0u) {
    results[i] = select(0u, 1u, h.instanceId != 0xffffffffu);
    return;
  }
  // Same bytes as array<InstancedBvhHit>, without requiring a second output binding.
  let base = 6u*i;
  results[base] = bitcast<u32>(h.t);
  results[base+1u] = bitcast<u32>(h.u);
  results[base+2u] = bitcast<u32>(h.v);
  results[base+3u] = h.instanceId;
  results[base+4u] = h.meshId;
  results[base+5u] = h.triangleId;
}
