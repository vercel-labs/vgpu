// Entry shader of the GPU test of `improved-perlin-noise.wgsl` (gpu.test.ts). Thread i reads
// `inputs[i]` (xyz the point, w the bits of the seed) and writes `outputs[i]`; `probe.mode` picks:
//   0: perlinNoise3 in x   1: perlinNoise2(xy) in x   2: perlinNoise3Gradient   3: perlinFbm3 in x
import { perlinFbm3, perlinNoise2, perlinNoise3, perlinNoise3Gradient } from "./improved-perlin-noise.wgsl";

struct Probe { mode: u32, count: u32, octaves: u32, lacunarity: f32, gain: f32 }

@group(0) @binding(0) var<uniform> probe: Probe;
@group(0) @binding(1) var<storage, read> inputs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outputs: array<vec4f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= probe.count) {
    return;
  }
  let p = inputs[i].xyz;
  let seed = bitcast<u32>(inputs[i].w);
  var result = vec4f(0.0);
  switch probe.mode {
    case 0u: { result.x = perlinNoise3(p, seed); }
    case 1u: { result.x = perlinNoise2(p.xy, seed); }
    case 2u: { result = perlinNoise3Gradient(p, seed); }
    default: { result.x = perlinFbm3(p, seed, probe.octaves, probe.lacunarity, probe.gain); }
  }
  outputs[i] = result;
}
