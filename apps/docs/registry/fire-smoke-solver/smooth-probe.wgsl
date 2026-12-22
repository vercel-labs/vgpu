// The smooth read at points along a line across a one-cell spike, for the tests.
import { FireSmokeGrid, fireSmokeSmooth } from "./fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var gas: texture_3d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  // Cells from the middle of the spike, -3 to 3 along x, a little off its centre on y and z.
  let from_ = vec3f(f32(id.x) / 32.0 * 6.0 - 3.0, 0.3, -0.6);
  results[id.x] = fireSmokeSmooth(gas, samp, grid, grid.origin + (vec3f(8.5) + from_) * grid.cell);
}
