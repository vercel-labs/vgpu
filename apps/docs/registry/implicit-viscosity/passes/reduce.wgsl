import { ImplicitViscosityState } from "../implicit-viscosity.wgsl";
@group(0) @binding(0) var<storage, read> state: array<ImplicitViscosityState>;
// r.z, b.b, relative residual, alpha or beta
@group(0) @binding(1) var<storage, read_write> stats: vec4f;
@group(0) @binding(2) var<uniform> phase: u32;
var<workgroup> sums: array<vec3f, 128>;

@compute @workgroup_size(128)
fn cs_main(@builtin(local_invocation_index) lane: u32) {
  var total = vec3f(0);
  for (var i = lane; i < arrayLength(&state); i += 128u) { total += state[i].dots; }
  sums[lane] = total;
  for (var n = 64u; n > 0u; n >>= 1u) {
    workgroupBarrier();
    if (lane < n) { sums[lane] += sums[lane+n]; }
  }
  if (lane != 0u) { return; }
  let s = sums[0];
  if (phase == 1u) {
    stats.w = 0;
    if (s.x > 0 && stats.z > 1e-6) { stats.w = stats.x / s.x; }
  } else {
    var beta = 0.0;
    if (phase == 2u && stats.x > 0 && stats.w > 0) { beta = s.x / stats.x; }
    let norm = select(stats.y, s.y, phase == 0u);
    stats = vec4f(s.x, norm, sqrt(s.z / max(norm, 1e-30)), beta);
  }
}
