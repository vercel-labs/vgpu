import { surfaceNetsCell } from "../surface-nets.wgsl";
struct SurfaceNetsGrid { size: vec3u, count: u32 }
@group(0) @binding(0) var<uniform> grid: SurfaceNetsGrid;
@group(0) @binding(1) var<storage, read> flags: array<u32>;
@group(0) @binding(2) var<storage, read> ranks: array<u32>;
@group(0) @binding(3) var<storage, read_write> positions: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= grid.count || flags[i] == 0u) { return; }
  let p = surfaceNetsCell(i, grid.size);
  positions[ranks[i]] = vec4f(vec3f(p) + 0.5, 1.0);
}
