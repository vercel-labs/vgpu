import { spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../spatial-hash-grid.wgsl";
@group(0) @binding(0) var<storage, read> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read> offsets: array<u32>;
@group(0) @binding(2) var<storage, read> counts: array<u32>;
@group(0) @binding(3) var<storage, read> indices: array<u32>;
@group(0) @binding(4) var<storage, read_write> hits: array<u32>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let p = positions[id.x].xyz;
  let d = vec3u(11, 7, 5);
  let start = spatialHashGridStart(spatialHashCell(p, d, 2.0));
  for (var i = 0u; i < 27u; i++) {
    let key = spatialHashGridStep(start, i, d);
    if (key >= arrayLength(&counts)) { continue; }
    for (var k = 0u; k < counts[key]; k++) {
      let j = indices[offsets[key]+k];
      let delta = positions[j].xyz - p;
      if (j != id.x && dot(delta,delta) <= 4.0) { hits[id.x*arrayLength(&positions)+j]++; }
    }
  }
}
