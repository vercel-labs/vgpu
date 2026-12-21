// Entry shader of the GPU tests of `multiscatter-energy-compensation.wgsl` (gpu.test.ts, through
// probe.ts). Renders a 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode`:
//   0: multiscatterSingleAlbedo(dfg)            1: multiscatterFresnelAverage(f0)
//   2: multiscatterLobe(eOut, eIn, eAvg)        3: multiscatterFresnel(f0 as fAvg, eAvg)
//   4: multiscatterCompensation(dfg, eAvg, f0)  5: multiscatterAverageAlbedo(roughness, steps, sampleCount)
//   6: multiscatterAverageAlbedoAt(table, roughness)
import {
  MultiscatterAverageAlbedo,
  multiscatterAverageAlbedo,
  multiscatterAverageAlbedoAt,
  multiscatterCompensation,
  multiscatterFresnel,
  multiscatterFresnelAverage,
  multiscatterLobe,
  multiscatterSingleAlbedo,
} from "./multiscatter-energy-compensation.wgsl";

struct Case {
  f0: vec3f, eOut: f32,
  dfg: vec2f, eIn: f32, eAvg: f32,
  roughness: f32, steps: u32, sampleCount: u32, _pad: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> table: MultiscatterAverageAlbedo;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return vec4f(multiscatterSingleAlbedo(c.dfg), 0.0, 0.0, 1.0); }
    case 1u: { return vec4f(multiscatterFresnelAverage(c.f0), 1.0); }
    case 2u: { return vec4f(multiscatterLobe(c.eOut, c.eIn, c.eAvg), 0.0, 0.0, 1.0); }
    case 3u: { return vec4f(multiscatterFresnel(c.f0, c.eAvg), 1.0); }
    case 4u: { return vec4f(multiscatterCompensation(c.dfg, c.eAvg, c.f0), 1.0); }
    case 5u: { return vec4f(multiscatterAverageAlbedo(c.roughness, c.steps, c.sampleCount), 0.0, 0.0, 1.0); }
    default: { return vec4f(multiscatterAverageAlbedoAt(table, c.roughness), 0.0, 0.0, 1.0); }
  }
}
