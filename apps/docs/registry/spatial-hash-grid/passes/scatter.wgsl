import { spatialHashCell, spatialHashIndex } from "../spatial-hash-grid.wgsl";
struct Grid { dimensions: vec3u, cellSize: f32 }
@group(0) @binding(0) var<uniform> grid: Grid;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> offsets: array<u32>;
@group(0) @binding(3) var<storage, read> slots: array<u32>;
@group(0) @binding(4) var<storage, read_write> indices: array<u32>;
@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + id.y * groups.x * 128u;
  if (i >= arrayLength(&slots)) { return; }
  let c = spatialHashCell(positions[i].xyz, grid.dimensions, grid.cellSize);
  let key = spatialHashIndex(c, grid.dimensions);
  indices[offsets[key] + slots[i]] = i;
}
