// Entry shader of the GPU tests of `split-sum-ibl.wgsl` (gpu.test.ts, through probe.ts). Renders a
// 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0: splitSumDfg(nv, roughness, sampleCount) in xy     1: splitSumHammersley(index, sampleCount) in xy
//   2: splitSumSpecular(prefiltered, dfg, f0)            3: splitSumLevel(roughness, levels) in x
//   4: splitSumSampleLevel(pdf, sampleCount, texels as a solid angle) in x
//   7: splitSumTexelSolidAngle(normal, (dfg.x, dfg.y) as the size) in x
//   5: splitSumFrame(normal) * (0.3, 0.5, 0.81)          6: splitSumDfgUv(nv, roughness) in xy
import { splitSumDfg, splitSumDfgUv, splitSumFrame, splitSumHammersley, splitSumLevel, splitSumSampleLevel, splitSumSpecular, splitSumTexelSolidAngle } from "./split-sum-ibl.wgsl";

struct Case {
  prefiltered: vec3f, nv: f32,
  f0: vec3f, roughness: f32,
  normal: vec3f, pdf: f32,
  dfg: vec2f, sampleCount: u32, levels: u32,
  index: u32, texels: f32, _pad0: f32, _pad1: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return vec4f(splitSumDfg(c.nv, c.roughness, c.sampleCount), 0.0, 1.0); }
    case 1u: { return vec4f(splitSumHammersley(c.index, c.sampleCount), 0.0, 1.0); }
    case 2u: { return vec4f(splitSumSpecular(c.prefiltered, c.dfg, c.f0), 1.0); }
    case 3u: { return vec4f(splitSumLevel(c.roughness, c.levels), 0.0, 0.0, 1.0); }
    case 4u: { return vec4f(splitSumSampleLevel(c.pdf, c.sampleCount, c.texels), 0.0, 0.0, 1.0); }
    case 5u: { return vec4f(splitSumFrame(c.normal) * vec3f(0.3, 0.5, 0.81), 1.0); }
    case 6u: { return vec4f(splitSumDfgUv(c.nv, c.roughness), 0.0, 1.0); }
    default: { return vec4f(splitSumTexelSolidAngle(c.normal, c.dfg), 0.0, 0.0, 1.0); }
  }
}
