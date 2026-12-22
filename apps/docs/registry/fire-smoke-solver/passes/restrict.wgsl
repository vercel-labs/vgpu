// Send what is still wrong down to the next grid. With twice the spacing its equation is four times the
// mean residual of the eight cells it covers.
import { FireSmokeLevel, fireSmokeCell, fireSmokeSide } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> level: FireSmokeLevel;
@group(0) @binding(1) var<storage, read> open: array<u32>;
@group(0) @binding(2) var<storage, read_write> rhs: array<f32>;
@group(0) @binding(3) var<storage, read_write> pressure: array<f32>;
fn residual(q: vec3u) -> f32 {
  let n = level.size;
  let i = fireSmokeCell(n, level.offset, q);
  let stride = vec3u(1u, n.x, n.x * n.y);
  let lower = unpack4x8unorm(open[i]);
  let p = pressure[i];
  var flow = 0.0;
  for (var a = 0u; a < 3u; a++) {
    if (q[a] > 0u) { flow += lower[a] * (pressure[i - stride[a]] - p); }
    else { flow -= fireSmokeSide(level.closed, 2u * a) * p; }
    if (q[a] + 1u < n[a]) { flow += unpack4x8unorm(open[i + stride[a]])[a] * (pressure[i + stride[a]] - p); }
    else { flow -= fireSmokeSide(level.closed, 2u * a + 1u) * p; }
  }
  return select(0.0, rhs[i] - flow, lower.w > 0.0);
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= level.coarse)) { return; }
  var sum = 0.0;
  for (var k = 0u; k < 8u; k++) { sum += residual(2u * id + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u)); }
  let i = fireSmokeCell(level.coarse, level.coarseOffset, id);
  rhs[i] = 0.5 * sum;
  pressure[i] = 0.0;
}
