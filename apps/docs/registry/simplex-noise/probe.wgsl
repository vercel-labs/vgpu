// Entry shader of the GPU test of `simplex-noise.wgsl` (gpu.test.ts). Thread i reads `points[i]` and
// `seeds[i]` and writes `outputs[i]`; `probe.mode` picks:
//   0: simplexNoise2(xy) in x   1: simplexNoise3(xyz) in x   2: simplexNoise4 in x   3: simplexNoise3Gradient
import { simplexNoise2, simplexNoise3, simplexNoise3Gradient, simplexNoise4 } from "./simplex-noise.wgsl";

struct Probe { mode: u32, count: u32 }

@group(0) @binding(0) var<uniform> probe: Probe;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read> seeds: array<u32>;
@group(0) @binding(3) var<storage, read_write> outputs: array<vec4f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= probe.count) {
    return;
  }
  let p = points[i];
  let seed = seeds[i];
  var result = vec4f(0.0);
  switch probe.mode {
    case 0u: { result.x = simplexNoise2(p.xy, seed); }
    case 1u: { result.x = simplexNoise3(p.xyz, seed); }
    case 2u: { result.x = simplexNoise4(p, seed); }
    default: { result = simplexNoise3Gradient(p.xyz, seed); }
  }
  outputs[i] = result;
}
