import { SpatialHashGridParams, spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../../spatial-hash-grid/spatial-hash-grid.wgsl";
import { sphPoly6 } from "../sph-fluid.wgsl";

@group(0) @binding(0) var<uniform> grid: SpatialHashGridParams;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> offsets: array<u32>;
@group(0) @binding(3) var<storage, read> counts: array<u32>;
@group(0) @binding(4) var<storage, read> indices: array<u32>;
@group(0) @binding(5) var<storage, read_write> densities: array<f32>;
@group(0) @binding(6) var<uniform> mass: f32;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  let p = positions[i].xyz;
  let h = grid.cellSize;
  let start = spatialHashGridStart(spatialHashCell(p, grid.dimensions, h));
  var rho = 0.0;
  for (var cell = 0u; cell < 27u; cell++) {
    let key = spatialHashGridStep(start, cell, grid.dimensions);
    if (key >= arrayLength(&counts)) { continue; }
    for (var k = 0u; k < counts[key]; k++) {
      let j = indices[offsets[key] + k];
      // Include self: even an isolated particle has positive density.
      rho += mass * sphPoly6(distance(p, positions[j].xyz), h);
    }
  }
  densities[i] = rho;
}
