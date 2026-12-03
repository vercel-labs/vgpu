// Entry shader of the GPU test of the cascade functions (gpu.test.ts). Renders an 8 x 8 grid of probes into
// an rgba32float target: probe (i, j) is point `8 j + i` of `probe.points`, whose xy is a rest position in
// metres and z the footprint (metres of water one pixel covers) given to the fade. `probe.mode` picks what
// the texel holds:
//   0: fftOceanCascadesSample(..., probe.weights, p).position
//   1: fftOceanCascadesSample(...).normal
//   2: fftOceanCascadesSample(...).foam in x
//   3: fftOceanCascadesDisplacement(...)   (uses sea.weights)
//   4: fftOceanCascadesFade(sea, footprint)
//   5: fftOceanSample(field0, ...).position  with FftOceanSurface(patchSizes.x, heightScale, choppyScale, 0)
//   6: fftOceanSample(field0, ...).normal
//   7: fftOceanSample(field0, ...).foam in x
//   8: fftOceanCascadesFadeRange(sea, footprint, probe.weights.x, probe.weights.y)
import {
  FftOceanCascades,
  FftOceanSurface,
  fftOceanCascadesDisplacement,
  fftOceanCascadesFade,
  fftOceanCascadesFadeRange,
  fftOceanCascadesSample,
  fftOceanSample,
} from "./fft-ocean.wgsl";

struct CascadesProbe {
  weights: vec3f,
  mode: u32,
  points: array<vec4f, 64>,
}

@group(0) @binding(0) var<uniform> sea: FftOceanCascades;
@group(0) @binding(1) var field0: texture_2d<f32>;
@group(0) @binding(2) var field1: texture_2d<f32>;
@group(0) @binding(3) var field2: texture_2d<f32>;
@group(0) @binding(4) var fieldSampler: sampler;
@group(0) @binding(5) var<uniform> probe: CascadesProbe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let cell = vec2u(floor(frag.xy));
  let point = probe.points[cell.y * 8u + cell.x];
  let p = point.xy;
  if (probe.mode == 4u) {
    return vec4f(fftOceanCascadesFade(sea, point.z), 1.0);
  }
  if (probe.mode == 8u) {
    return vec4f(fftOceanCascadesFadeRange(sea, point.z, probe.weights.x, probe.weights.y), 1.0);
  }
  if (probe.mode == 3u) {
    return vec4f(fftOceanCascadesDisplacement(field0, field1, field2, fieldSampler, sea, p), 1.0);
  }
  if (probe.mode < 3u) {
    let s = fftOceanCascadesSample(field0, field1, field2, fieldSampler, sea, probe.weights, p);
    if (probe.mode == 0u) { return vec4f(s.position, 1.0); }
    if (probe.mode == 1u) { return vec4f(s.normal, 1.0); }
    return vec4f(s.foam, 0.0, 0.0, 1.0);
  }
  let surface = FftOceanSurface(sea.patchSizes.x, sea.heightScale, sea.choppyScale, 0.0);
  let s = fftOceanSample(field0, fieldSampler, surface, p);
  if (probe.mode == 5u) { return vec4f(s.position, 1.0); }
  if (probe.mode == 6u) { return vec4f(s.normal, 1.0); }
  return vec4f(s.foam, 0.0, 0.0, 1.0);
}
