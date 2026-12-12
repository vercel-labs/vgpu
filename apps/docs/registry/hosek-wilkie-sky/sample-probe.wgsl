// Entry shader of the GPU tests of `hosek-wilkie-sky.wgsl` (gpu.test.ts). Renders a 64 x 1 rgba32float
// target: texel i evaluates `batch.cases[i]` with the one `state` of the draw. `probe.mode`:
//   0 hosekWilkieSkyRadiance(state, direction)       1 hosekWilkieSkyRadianceAngles(state, theta, gamma)
//   2 hosekWilkieSkyDistribution(state, cosTheta, gamma)   3 hosekWilkieSkyChi(state.h, cos(gamma))
//   4 hosekWilkieSkyAngle(direction, state.sunDirection) in x
//   5 the members of `state`, texel k = row k (a, b, ..., i, radiance, sunDirection) with its pad in w
import {
  HosekWilkieSkyState,
  hosekWilkieSkyAngle,
  hosekWilkieSkyChi,
  hosekWilkieSkyDistribution,
  hosekWilkieSkyRadiance,
  hosekWilkieSkyRadianceAngles,
} from "./hosek-wilkie-sky.wgsl";

struct Case { direction: vec3f, theta: f32, gamma: f32, cosTheta: f32, _pad0: f32, _pad1: f32 }
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> state: HosekWilkieSkyState;

fn row(k: u32) -> vec4f {
  switch (k) {
    case 0u: { return vec4f(state.a, state._pad0); }
    case 1u: { return vec4f(state.b, state._pad1); }
    case 2u: { return vec4f(state.c, state._pad2); }
    case 3u: { return vec4f(state.d, state._pad3); }
    case 4u: { return vec4f(state.e, state._pad4); }
    case 5u: { return vec4f(state.f, state._pad5); }
    case 6u: { return vec4f(state.g, state._pad6); }
    case 7u: { return vec4f(state.h, state._pad7); }
    case 8u: { return vec4f(state.i, state._pad8); }
    case 9u: { return vec4f(state.radiance, state._pad9); }
    default: { return vec4f(state.sunDirection, state._pad10); }
  }
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let index = u32(floor(frag.x));
  let c = batch.cases[index];
  switch (probe.mode) {
    case 0u: { return vec4f(hosekWilkieSkyRadiance(state, c.direction), 1.0); }
    case 1u: { return vec4f(hosekWilkieSkyRadianceAngles(state, c.theta, c.gamma), 1.0); }
    case 2u: { return vec4f(hosekWilkieSkyDistribution(state, c.cosTheta, c.gamma), 1.0); }
    case 3u: { return vec4f(hosekWilkieSkyChi(state.h, cos(c.gamma)), 1.0); }
    case 4u: { return vec4f(hosekWilkieSkyAngle(c.direction, state.sunDirection), 0.0, 0.0, 1.0); }
    default: { return row(index); }
  }
}
