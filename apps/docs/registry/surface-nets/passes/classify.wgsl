import { surfaceNetsCell, surfaceNetsEdges } from "../surface-nets.wgsl";
struct SurfaceNetsGrid { size: vec3u, count: u32 }
@group(0) @binding(0) var<uniform> grid: SurfaceNetsGrid;
@group(0) @binding(1) var<storage, read> mask: array<u32>;
@group(0) @binding(2) var<storage, read_write> flags: array<u32>;
@group(0) @binding(3) var<storage, read_write> lengths: array<u32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= grid.count) { return; }
  let p = surfaceNetsCell(i, grid.size);
  let samples = grid.size + 1u;
  var corners = 0u;
  for (var k = 0u; k < 8u; k++) {
    let q = p + (vec3u(k, k >> 1u, k >> 2u) & vec3u(1u));
    let at = q.x + samples.x * (q.y + samples.y * q.z);
    if (mask[at] != 0u) { corners |= 1u << k; }
  }
  flags[i] = u32(corners != 0u && corners != 255u);
  lengths[i] = 6u * countOneBits(surfaceNetsEdges(p, corners));
}
