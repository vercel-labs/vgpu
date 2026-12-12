// Entry shader of the GPU test of `curl-noise.wgsl` (gpu.test.ts). Thread i reads `inputs[i]` (xyz the
// position, w the time) and `seeds[i]`, and writes curlNoise3 into `outputs[i].xyz`.
import { curlNoise3 } from "./curl-noise.wgsl";

struct Probe { count: u32 }

@group(0) @binding(0) var<uniform> probe: Probe;
@group(0) @binding(1) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(2) var<storage, read> seeds: array<u32>;
@group(0) @binding(3) var<storage, read_write> outputs: array<vec4f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= probe.count) {
    return;
  }
  outputs[i] = vec4f(curlNoise3(inputs[i].xyz, inputs[i].w, seeds[i]), 0.0);
}
