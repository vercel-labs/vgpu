// Points that give off gas, for setting any shape on fire. Each shares its strength among the eight cells around
// it by distance. The sums are whole numbers, 65536 to a strength of 1, so many points can add to one cell.
import { FireSmokeGrid } from "../fire-smoke-solver.wgsl";
import { simplexNoise4 } from "../../simplex-noise/simplex-noise.wgsl";
struct Wicks { count: u32, time: f32, unrest: f32, scale: f32 }
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> wicks: Wicks;
@group(0) @binding(2) var<storage, read> points: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> given: array<atomic<u32>>;

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + 64u * groups.x * id.y;
  if (i < arrayLength(&given)) { atomicStore(&given[i], 0u); }
}
@compute @workgroup_size(64) fn give(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + 64u * groups.x * id.y;
  if (i >= wicks.count) { return; }
  let wick = points[i];
  var strength = clamp(wick.w, 0.0, 1.0);
  if (strength <= 0.0) { return; }
  let noise = simplexNoise4(vec4f(wick.xyz / wicks.scale, 1.7 * wicks.time), 211u);
  strength *= mix(1.0, smoothstep(-0.35, 0.45, noise), wicks.unrest);
  let p = (wick.xyz - grid.origin) / grid.cell - 0.5;
  let base = vec3i(floor(p));
  let f = p - floor(p);
  let n = vec3i(grid.size);
  for (var k = 0; k < 8; k++) {
    let far = vec3i(k & 1, (k >> 1) & 1, k >> 2);
    let q = base + far;
    if (any(q < vec3i(0)) || any(q >= n)) { continue; }
    let w = mix(1.0 - f, f, vec3f(far));
    atomicAdd(&given[q.x + n.x * (q.y + n.y * q.z)], u32(65536.0 * strength * w.x * w.y * w.z + 0.5));
  }
}
