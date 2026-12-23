// Every frame, step 2: each vertex adds up the light its links bring.
import { bakedSubsurfaceUnpack } from "../types.wgsl";
struct Gather { vertices: u32, links: u32 }
@group(0) @binding(0) var<storage, read> irradiance: array<vec4f>;
@group(0) @binding(1) var<storage, read> pooled: array<vec4f>;
@group(0) @binding(2) var<storage, read> links: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> scattered: array<vec4f>;
@group(0) @binding(4) var<uniform> gather: Gather;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= gather.vertices) { return; }
  var sum = vec3f(0.0);
  let first = id.x * gather.links;
  for (var i = first; i < first + gather.links; i++) {
    let link = links[i];
    if (link.y == 0u) { break; }
    var light: vec3f;
    if (link.x < gather.vertices) { light = irradiance[link.x].rgb; } else { light = pooled[link.x - gather.vertices].rgb; }
    sum += bakedSubsurfaceUnpack(link.y) * light;
  }
  scattered[id.x] = vec4f(sum, 1.0);
}
