// Entry shader of the GPU test of the exported functions of `jacobian-foam.wgsl` (gpu.test.ts). Renders a
// 32 x 32 grid of probes into an rgba32float target; probe (i, j) has the rest position
// p = probe.origin + vec2f(i, j) * probe.step (metres) and the index n = 32 j + i. `probe.mode` picks:
//   0: (jacobianFoamJacobian(p), jacobianFoamCoverage(J, threshold, softness), jacobianFoamSample(map, p), 0)
//   1: f = n / 1023; (jacobianFoamPack(f), jacobianFoamFade(f, probe.coverage, deltaSeconds, lifetime), unpack(pack(f)))
//   2: J = -1 + 3 n / 1023; (jacobianFoamCoverage(J, threshold, softness), unpack(vec2f(f, f / 2 - 0.1)), 0, 0)
//      with f = n / 1023
import {
  jacobianFoamCoverage,
  jacobianFoamFade,
  jacobianFoamJacobian,
  jacobianFoamPack,
  jacobianFoamSample,
  jacobianFoamUnpack,
} from "./jacobian-foam.wgsl";

struct Probe {
  scale: vec3f,
  patchSize: f32,
  origin: vec2f,
  step: f32,
  texelMetres: f32,
  threshold: f32,
  softness: f32,
  lifetime: f32,
  deltaSeconds: f32,
  coverage: f32,
  mode: u32,
  _pad: u32,
}

@group(0) @binding(0) var<uniform> probe: Probe;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
@group(0) @binding(3) var map: texture_2d<f32>;
@group(0) @binding(4) var mapSampler: sampler;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let cell = floor(frag.xy);
  let n = cell.y * 32.0 + cell.x;
  let f = n / 1023.0;
  if (probe.mode == 1u) {
    let packed = jacobianFoamPack(f);
    return vec4f(
      packed,
      jacobianFoamFade(f, probe.coverage, probe.deltaSeconds, probe.lifetime),
      jacobianFoamUnpack(packed),
    );
  }
  if (probe.mode == 2u) {
    let jacobian = -1.0 + 3.0 * f;
    return vec4f(
      jacobianFoamCoverage(jacobian, probe.threshold, probe.softness),
      jacobianFoamUnpack(vec2f(f, f / 2.0 - 0.1)),
      0.0,
      0.0,
    );
  }
  let p = probe.origin + cell * probe.step;
  let jacobian = jacobianFoamJacobian(field, fieldSampler, probe.scale, probe.patchSize, probe.texelMetres, p);
  return vec4f(
    jacobian,
    jacobianFoamCoverage(jacobian, probe.threshold, probe.softness),
    jacobianFoamSample(map, mapSampler, probe.patchSize, p),
    0.0,
  );
}
