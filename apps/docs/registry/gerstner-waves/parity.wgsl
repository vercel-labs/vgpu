// Entry shader of the GPU parity test. Renders a 32 x 32 grid of rest points into an rgba32float
// target: texel (i, j) belongs to p0 = ((i - 16) * 1.25, (j - 16) * 1.25). `params.mode` picks what
// the texel holds:
//   0: gerstnerSample(...).position
//   1: gerstnerSample(...).normal
//   2: gerstnerDisplacement(...) - (gerstnerSample(...).position - vec3f(p0.x, 0, p0.y)), expected 0
import { GerstnerWaves, gerstnerDisplacement, gerstnerSample } from "./gerstner.wgsl";

struct Params { time: f32, mode: u32 }

@group(0) @binding(0) var<uniform> waves: GerstnerWaves;
@group(0) @binding(1) var<uniform> params: Params;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let cell = floor(frag.xy);
  let p0 = (cell - vec2f(16.0)) * 1.25;
  let result = gerstnerSample(waves, p0, params.time);
  if (params.mode == 0u) {
    return vec4f(result.position, 1.0);
  }
  if (params.mode == 1u) {
    return vec4f(result.normal, 1.0);
  }
  let displacement = gerstnerDisplacement(waves, p0, params.time);
  let expected = result.position - vec3f(p0.x, 0.0, p0.y);
  return vec4f(displacement - expected, 1.0);
}
