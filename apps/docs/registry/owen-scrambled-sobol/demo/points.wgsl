// Fills `points` for the view of `owen-scrambled-sobol`: entry i holds sample i of the sequence (seed 7)
// in dimensions 0 and 1 (xy) and 2 and 3 (zw); `random` holds two pcg-hash random numbers per entry,
// for comparison.
import { sobolOwen4d } from "../owen-scrambled-sobol.wgsl";
import { pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";

struct Count { value: u32 }

@group(0) @binding(0) var<uniform> count: Count;
@group(0) @binding(1) var<storage, read_write> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> random: array<vec2f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= count.value) {
    return;
  }
  points[i] = sobolOwen4d(i, 7u);
  let h = pcgHash3d(vec3u(i, 7u, 99u));
  random[i] = vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y));
}
