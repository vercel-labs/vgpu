import { MarchingCubesGrid, marchingCubesCell, marchingCubesCorner, marchingCubesIndex } from "../marching-cubes.wgsl";

@group(0) @binding(0) var<uniform> grid: MarchingCubesGrid;
@group(0) @binding(1) var<storage, read> field: array<f32>;
@group(0) @binding(2) var<storage, read> cases: array<u32>;
@group(0) @binding(3) var<storage, read_write> rows: array<u32>;
@group(0) @binding(4) var<storage, read_write> counts: array<u32>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&rows)) { return; }
  let cell = marchingCubesCell(id.x, grid.size);
  var mask = 0u;
  for (var bit = 0u; bit < 8u; bit++) {
    let value = field[marchingCubesIndex(cell + marchingCubesCorner(bit), grid.size)];
    if (value >= grid.isoLevel) { mask |= 1u << bit; }
  }
  rows[id.x] = mask * 13u;
  counts[id.x] = cases[mask * 13u];
}
