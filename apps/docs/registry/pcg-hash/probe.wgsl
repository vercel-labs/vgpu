// Entry shader of the GPU test of `pcg-hash.wgsl` (gpu.test.ts). Thread i reads `inputs[i]` and writes
// `outputs[i]`; `probe.mode` picks the function:
//   0: pcgHash(x) in x    1: pcgHash2d(xy) in xy    2: pcgHash3d(xyz) in xyz    3: pcgHash4d(xyzw)
//   4: the bits of pcgHashToUnit(x) in x
import { pcgHash, pcgHash2d, pcgHash3d, pcgHash4d, pcgHashToUnit } from "./pcg-hash.wgsl";

struct Probe { mode: u32, count: u32 }

@group(0) @binding(0) var<uniform> probe: Probe;
@group(0) @binding(1) var<storage, read> inputs: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> outputs: array<vec4u>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= probe.count) {
    return;
  }
  let v = inputs[i];
  var result = vec4u(0u);
  switch probe.mode {
    case 0u: { result.x = pcgHash(v.x); }
    case 1u: { result = vec4u(pcgHash2d(v.xy), 0u, 0u); }
    case 2u: { result = vec4u(pcgHash3d(v.xyz), 0u); }
    case 3u: { result = pcgHash4d(v); }
    default: { result.x = bitcast<u32>(pcgHashToUnit(v.x)); }
  }
  outputs[i] = result;
}
