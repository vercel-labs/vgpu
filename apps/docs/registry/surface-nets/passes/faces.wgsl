import { surfaceNetsCell, surfaceNetsEdges } from "../surface-nets.wgsl";
struct SurfaceNetsGrid { size: vec3u, count: u32 }
@group(0) @binding(0) var<uniform> grid: SurfaceNetsGrid;
@group(0) @binding(1) var<storage, read> mask: array<u32>;
@group(0) @binding(2) var<storage, read> ranks: array<u32>;
@group(0) @binding(3) var<storage, read> offsets: array<u32>;
@group(0) @binding(4) var<storage, read_write> indices: array<u32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= grid.count) { return; }
  let p = surfaceNetsCell(i, grid.size);
  let n = grid.size + 1u;
  let base = p.x + n.x * (p.y + n.y * p.z);
  let inside = mask[base] != 0u;
  let corners = u32(inside) | (u32(mask[base+1u] != 0u) << 1u) |
    (u32(mask[base+n.x] != 0u) << 2u) | (u32(mask[base+n.x*n.y] != 0u) << 4u);
  let edges = surfaceNetsEdges(p, corners);
  let stride = vec3u(1u, grid.size.x, grid.size.x * grid.size.y);
  var dst = offsets[i];
  for (var axis = 0u; axis < 3u; axis++) {
    if ((edges & (1u << axis)) == 0u) { continue; }
    // The other two axes in cyclic order give the positive normal.
    let u = stride[(axis + 1u) % 3u];
    let v = stride[(axis + 2u) % 3u];
    indices[dst] = ranks[i];
    indices[dst+1u] = ranks[i - select(v, u, inside)];
    indices[dst+2u] = ranks[i-u-v];
    indices[dst+3u] = ranks[i];
    indices[dst+4u] = ranks[i-u-v];
    indices[dst+5u] = ranks[i - select(u, v, inside)];
    dst += 6u;
  }
}
