// Entry shader of the GPU tests of `thin-film-iridescence.wgsl` (gpu.test.ts, through probe.ts). Renders
// a 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0: thinFilmReflectance(wavelength, cosTheta, thickness, etaFilm, etaBase.g, kappaBase.g) in x
//   1: thinFilmFresnel(cosTheta, thickness, etaFilm, etaBase, kappaBase)
//   2: thinFilmColorMatching(wavelength)        3: thinFilmXyzToRgb(etaBase as xyz)
//   4: thinFilmBaseIndex(wavelength, etaBase) in x
//   5: thinFilmComplexSqrt(etaBase.xy) in xy      6: thinFilmComplexDiv(etaBase.xy, kappaBase.xy) in xy
import { thinFilmBaseIndex, thinFilmColorMatching, thinFilmComplexDiv, thinFilmComplexSqrt, thinFilmFresnel, thinFilmReflectance, thinFilmXyzToRgb } from "./thin-film-iridescence.wgsl";

struct Case {
  etaBase: vec3f, wavelength: f32,
  kappaBase: vec3f, cosTheta: f32,
  thickness: f32, etaFilm: f32, _pad0: f32, _pad1: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return vec4f(thinFilmReflectance(c.wavelength, c.cosTheta, c.thickness, c.etaFilm, c.etaBase.g, c.kappaBase.g), 0.0, 0.0, 1.0); }
    case 1u: { return vec4f(thinFilmFresnel(c.cosTheta, c.thickness, c.etaFilm, c.etaBase, c.kappaBase), 1.0); }
    case 2u: { return vec4f(thinFilmColorMatching(c.wavelength), 1.0); }
    case 3u: { return vec4f(thinFilmXyzToRgb(c.etaBase), 1.0); }
    case 4u: { return vec4f(thinFilmBaseIndex(c.wavelength, c.etaBase), 0.0, 0.0, 1.0); }
    case 5u: { return vec4f(thinFilmComplexSqrt(c.etaBase.xy), 0.0, 1.0); }
    default: { return vec4f(thinFilmComplexDiv(c.etaBase.xy, c.kappaBase.xy), 0.0, 1.0); }
  }
}
