// Net flow out of each cell, minus what the burning gas asked for, in cells of speed.
import { FireSmokeGrid } from "../fire-smoke-solver.wgsl";
import { FireSmokeLevel } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> level: FireSmokeLevel;
@group(0) @binding(2) var velocity: texture_3d<f32>;
@group(0) @binding(3) var<storage, read> open: array<u32>;
@group(0) @binding(4) var<storage, read> wanted: array<f32>;
@group(0) @binding(5) var<storage, read_write> rhs: array<f32>;

fn openness(q: vec3u, axis: u32) -> f32 {
  if (q[axis] == 0u) { return f32((level.closed & (1u << (2u * axis))) == 0u); }
  if (q[axis] == level.size[axis]) { return f32((level.closed & (2u << (2u * axis))) == 0u); }
  return unpack4x8unorm(open[q.x + level.size.x * (q.y + level.size.y * q.z)])[axis];
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= level.size)) { return; }
  let i = id.x + level.size.x * (id.y + level.size.y * id.z);
  if (unpack4x8unorm(open[i]).w == 0.0) { rhs[i] = 0.0; return; }
  var sum = -grid.cell * wanted[i];
  let low = textureLoad(velocity, id, 0);
  for (var a = 0u; a < 3u; a++) {
    var next = id;
    next[a] += 1u;
    sum += openness(next, a) * textureLoad(velocity, next, 0)[a] - openness(id, a) * low[a];
  }
  rhs[i] = sum;
}
