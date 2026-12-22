// Entry shader of the GPU tests of `oklab-color.wgsl` (gpu.test.ts, through probe.ts). Renders a
// 64 x 1 rgba32float target: texel i evaluates case `batch.cases[i]`, whose `first.xyz` and `second.xyz`
// are the vector arguments and `first.w` the scalar. `probe.mode` picks the function:
//   0: oklabCbrt(first)              1: oklabFromLinearSrgb(first)   2: linearSrgbFromOklab(first)
//   3: oklchFromOklab(first)         4: oklabFromOklch(first)        5: oklabMix(first, second, first.w)
//   6: oklabLinearFromSrgb(first)    7: oklabSrgbFromLinear(first)
import {
  linearSrgbFromOklab,
  oklabCbrt,
  oklabFromLinearSrgb,
  oklabFromOklch,
  oklabLinearFromSrgb,
  oklabMix,
  oklabSrgbFromLinear,
  oklchFromOklab,
} from "./oklab-color.wgsl";

struct Case { first: vec4f, second: vec4f }
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  let x = c.first.xyz;
  switch probe.mode {
    case 0u: { return vec4f(oklabCbrt(x), 1.0); }
    case 1u: { return vec4f(oklabFromLinearSrgb(x), 1.0); }
    case 2u: { return vec4f(linearSrgbFromOklab(x), 1.0); }
    case 3u: { return vec4f(oklchFromOklab(x), 1.0); }
    case 4u: { return vec4f(oklabFromOklch(x), 1.0); }
    case 5u: { return vec4f(oklabMix(x, c.second.xyz, c.first.w), 1.0); }
    case 6u: { return vec4f(oklabLinearFromSrgb(x), 1.0); }
    default: { return vec4f(oklabSrgbFromLinear(x), 1.0); }
  }
}
