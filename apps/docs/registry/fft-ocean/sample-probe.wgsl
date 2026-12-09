// Entry shader of the GPU test of `fftOceanSample` (gpu.test.ts). Renders a 32 x 32 grid of probes into
// an rgba32float target: probe (i, j) looks at the field texel (8 i + 3, 8 j + 3) + `probe.shift`,
// whose rest position is texel * patchSize / 256 metres. `probe.mode` picks what the texel holds:
//   0: fftOceanSample(...).position
//   1: fftOceanSample(...).normal
//   2: fftOceanDisplacement(...)
//   3: fftOceanSample(...).foam in x
import { FftOceanSurface, fftOceanDisplacement, fftOceanSample } from "./fft-ocean.wgsl";

struct Probe { shift: vec2f, mode: u32, _pad: u32 }

@group(0) @binding(0) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
@group(0) @binding(3) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let cell = floor(frag.xy);
  let texel = cell * 8.0 + vec2f(3.0) + probe.shift;
  let p = texel * ocean.patchSize / 256.0;
  if (probe.mode == 2u) {
    return vec4f(fftOceanDisplacement(field, fieldSampler, ocean, p), 1.0);
  }
  let s = fftOceanSample(field, fieldSampler, ocean, p);
  if (probe.mode == 0u) {
    return vec4f(s.position, 1.0);
  }
  if (probe.mode == 1u) {
    return vec4f(s.normal, 1.0);
  }
  return vec4f(s.foam, 0.0, 0.0, 1.0);
}
