// Entry shader of the GPU tests of `sh-irradiance.wgsl` (gpu.test.ts, through probe.ts). Renders a
// 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]` with the coefficients `sh`.
// `probe.mode` picks the function:
//   0, 1, 2: shBasis9(direction)[3 mode .. 3 mode + 2]
//   3: shIrradiance(sh, direction)      4: shRadiance(sh, direction)
//   5: shEquirectDirection(uv)          6: shEquirectUv(direction) in xy
//   7: shEquirectTexelSolidAngle(row, size) in x
import { ShL2, shBasis9, shEquirectDirection, shEquirectTexelSolidAngle, shEquirectUv, shIrradiance, shRadiance } from "./sh-irradiance.wgsl";

struct Case {
  direction: vec3f, row: u32,
  uv: vec2f, size: vec2u,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> sh: ShL2;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  let y = shBasis9(c.direction);
  switch probe.mode {
    case 0u: { return vec4f(y[0], y[1], y[2], 1.0); }
    case 1u: { return vec4f(y[3], y[4], y[5], 1.0); }
    case 2u: { return vec4f(y[6], y[7], y[8], 1.0); }
    case 3u: { return vec4f(shIrradiance(sh, c.direction), 1.0); }
    case 4u: { return vec4f(shRadiance(sh, c.direction), 1.0); }
    case 5u: { return vec4f(shEquirectDirection(c.uv), 1.0); }
    case 6u: { return vec4f(shEquirectUv(c.direction), 0.0, 1.0); }
    default: { return vec4f(shEquirectTexelSolidAngle(c.row, c.size), 0.0, 0.0, 1.0); }
  }
}
