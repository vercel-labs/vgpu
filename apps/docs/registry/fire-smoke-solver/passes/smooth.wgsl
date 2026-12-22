// Red-black Gauss-Seidel on one grid of the stack: half of the cells read only the other half.
import { FireSmokeLevel, fireSmokeCell, fireSmokeSide } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> level: FireSmokeLevel;
@group(0) @binding(1) var<storage, read> open: array<u32>;
@group(0) @binding(2) var<storage, read> rhs: array<f32>;
@group(0) @binding(3) var<storage, read_write> pressure: array<f32>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = vec3u(2u * id.x + ((id.y + id.z + level.colour) & 1u), id.yz);
  let n = level.size;
  if (any(q >= n)) { return; }
  let i = fireSmokeCell(n, level.offset, q);
  let stride = vec3u(1u, n.x, n.x * n.y);
  let lower = unpack4x8unorm(open[i]);
  var total = 0.0;
  var sum = 0.0;
  for (var a = 0u; a < 3u; a++) {
    if (q[a] > 0u) { total += lower[a]; sum += lower[a] * pressure[i - stride[a]]; }
    else { total += fireSmokeSide(level.closed, 2u * a); }
    if (q[a] + 1u < n[a]) {
      let w = unpack4x8unorm(open[i + stride[a]])[a];
      total += w;
      sum += w * pressure[i + stride[a]];
    } else { total += fireSmokeSide(level.closed, 2u * a + 1u); }
  }
  pressure[i] = select(0.0, (sum - rhs[i]) / total, total > 1e-4);
}
