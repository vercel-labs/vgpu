// Bring the coarse correction back up, blended between the eight nearest coarse cells.
import { FireSmokeLevel, fireSmokeCell } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> level: FireSmokeLevel;
@group(0) @binding(1) var<storage, read> open: array<u32>;
@group(0) @binding(2) var<storage, read_write> pressure: array<f32>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= level.size)) { return; }
  let i = fireSmokeCell(level.size, level.offset, id);
  if (unpack4x8unorm(open[i]).w == 0.0) { return; }
  let near = vec3i(id / 2u);
  let step = 2 * vec3i(id & vec3u(1u)) - 1;
  let top = vec3i(level.coarse) - 1;
  var sum = 0.0;
  for (var k = 0; k < 8; k++) {
    let far = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    let q = near + far * step;
    let w = select(0.75, 0.25, far.x == 1) * select(0.75, 0.25, far.y == 1) * select(0.75, 0.25, far.z == 1);
    // Outside an open side the correction changes sign; at a closed side it repeats.
    var side = 1.0;
    for (var a = 0u; a < 3u; a++) {
      if (q[a] < 0) { side *= select(-1.0, 1.0, (level.closed & (1u << (2u * a))) != 0u); }
      if (q[a] > top[a]) { side *= select(-1.0, 1.0, (level.closed & (2u << (2u * a))) != 0u); }
    }
    sum += w * side * pressure[fireSmokeCell(level.coarse, level.coarseOffset, vec3u(clamp(q, vec3i(0), top)))];
  }
  pressure[i] += sum;
}
