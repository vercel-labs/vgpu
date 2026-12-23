// Points that burn, for setting any shape on fire. This pass only sorts them by where they are, so that a cell of
// gas can find the few beside it: every cell heads a chain of the points in it, each naming the next. What a
// point gives off is worked out by the gas itself, like an emitter's (see react.wgsl).
import { FireSmokeGrid } from "../fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> count: u32;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
// One more cell than the gas on each side, for points in the outer half of the first cells.
@group(0) @binding(3) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> following: array<u32>;
const NONE = 0xffffffffu;

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + 64u * groups.x * id.y;
  if (i < arrayLength(&heads)) { atomicStore(&heads[i], NONE); }
}
@compute @workgroup_size(64) fn link(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + 64u * groups.x * id.y;
  if (i >= count || points[i].w <= 0.0) { return; }
  // The lowest of the eight cells whose middles surround the point.
  let q = vec3i(floor((points[i].xyz - grid.origin) / grid.cell - 0.5)) + 1;
  let n = vec3i(grid.size) + 1;
  if (any(q < vec3i(0)) || any(q >= n)) { return; }
  following[i] = atomicExchange(&heads[q.x + n.x * (q.y + n.y * q.z)], i);
}
