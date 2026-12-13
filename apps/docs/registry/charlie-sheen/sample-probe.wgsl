// Entry shader of the GPU tests of `charlie-sheen.wgsl` (gpu.test.ts, through probe.ts). Renders a
// 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0: charlieSheenDistribution(nh, alpha)          1: charlieSheenVisibility(nv, nl, lambdaView, lambdaLight)
//   2: charlieSheen(nh, nv, nl, alpha, lambdas)     3: charlieSheenTableUv(nv, alpha) in xy
//   4: charlieSheenBaseScale(albedo, sheenColor)
import { charlieSheen, charlieSheenBaseScale, charlieSheenDistribution, charlieSheenTableUv, charlieSheenVisibility } from "./charlie-sheen.wgsl";

struct Case {
  sheenColor: vec3f, nh: f32,
  nv: f32, nl: f32, alpha: f32, lambdaView: f32,
  lambdaLight: f32, albedo: f32, _pad0: f32, _pad1: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return vec4f(charlieSheenDistribution(c.nh, c.alpha), 0.0, 0.0, 1.0); }
    case 1u: { return vec4f(charlieSheenVisibility(c.nv, c.nl, c.lambdaView, c.lambdaLight), 0.0, 0.0, 1.0); }
    case 2u: { return vec4f(charlieSheen(c.nh, c.nv, c.nl, c.alpha, c.lambdaView, c.lambdaLight), 0.0, 0.0, 1.0); }
    case 3u: { return vec4f(charlieSheenTableUv(c.nv, c.alpha), 0.0, 1.0); }
    default: { return vec4f(charlieSheenBaseScale(c.albedo, c.sheenColor), 0.0, 0.0, 1.0); }
  }
}
