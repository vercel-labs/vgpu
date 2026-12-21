import { MarchingCubesGrid, marchingCubesCell, marchingCubesCorner, marchingCubesIndex, marchingCubesFraction } from "../marching-cubes.wgsl";

@group(0) @binding(0) var<uniform> grid: MarchingCubesGrid;
@group(0) @binding(1) var<storage, read> field: array<f32>;
@group(0) @binding(2) var<storage, read> cases: array<u32>;
@group(0) @binding(3) var<storage, read> rows: array<u32>;
@group(0) @binding(4) var<storage, read> offsets: array<u32>;
@group(0) @binding(5) var<storage, read_write> vertices: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> args: array<u32, 4>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&rows)) { return; }
  let row = rows[id.x];
  let count = cases[row];
  let base = offsets[id.x];
  if (id.x + 1u == arrayLength(&rows)) {
    args = array<u32, 4>(base + count, 1u, 0u, 0u);
  }
  let cell = marchingCubesCell(id.x, grid.size);
  for (var j = 0u; j < count; j++) {
    let edge = cases[row + 1u + j];
    let a = cell + marchingCubesCorner(edge & 7u);
    let b = cell + marchingCubesCorner(edge >> 3u);
    let t = marchingCubesFraction(field[marchingCubesIndex(a, grid.size)], field[marchingCubesIndex(b, grid.size)], grid.isoLevel);
    vertices[base + j] = vec4f(vec3f(a) + vec3f(b - a) * t, 1.0);
  }
}
