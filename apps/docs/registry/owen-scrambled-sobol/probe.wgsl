// Entry shader of the GPU test of `owen-scrambled-sobol.wgsl` (gpu.test.ts). Thread i reads `inputs[i]`
// = (index, dimension, seed, value) and writes `outputs[i]`; `probe.mode` picks:
//   0: sobolOwenBits(index, dimension, seed) in x       1: the bits of sobolOwen4d(index, seed)
//   2: sobolOwenScramble(value, seed) in x           3: sobolOwenSobol(index, dimension) in x
//   4: the bits of sobolOwen(index, dimension, seed) and of sobolOwen2d(index, seed) in x, y, z
//   w: the same scalar selected from its four-axis group
//   5: sobolOwenPlainBits(index, dimension) in x, scrambled with the key of sobolOwenBits in y
import { sobolOwen, sobolOwen2d, sobolOwen4d, sobolOwenBits, sobolOwenGroup, sobolOwenHashCombine, sobolOwenPlainBits, sobolOwenScramble, sobolOwenSobol } from "./owen-scrambled-sobol.wgsl";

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
    case 0u: { result.x = sobolOwenBits(v.x, v.y, v.z); }
    case 1u: { result = bitcast<vec4u>(sobolOwen4d(v.x, v.z)); }
    case 2u: { result.x = sobolOwenScramble(v.w, v.z); }
    case 3u: { result.x = sobolOwenSobol(v.x, v.y); }
    case 5u: {
      result.x = sobolOwenPlainBits(v.x, v.y);
      result.y = sobolOwenScramble(result.x, sobolOwenHashCombine(v.z, v.y));
    }
    default: {
      let group = sobolOwenGroup(v.x, v.y >> 2u, v.z);
      result = bitcast<vec4u>(vec4f(sobolOwen(v.x, v.y, v.z), sobolOwen2d(v.x, v.z), group[v.y & 3u]));
    }
  }
  outputs[i] = result;
}
