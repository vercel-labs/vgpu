// Entry shader of the GPU tests of `filmic-tone-curves.wgsl` (gpu.test.ts). Renders a 64 x 1
// rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0 Reinhard   1 extended Reinhard   2 extended Reinhard on luminance   3 its inverse
//   4 Hable partial   5 Hable   6 Hable inverse   7 PBR Neutral   8 PBR Neutral inverse
//   9 luminance in x   10 the members of `batch.cases[0].curve` (texel 0: A B C D, texel 1: E F W b)
//   11 Hable with FILMIC_TONE_CURVES_HABLE_DEFAULT (no uniform)
import {
  FILMIC_TONE_CURVES_HABLE_DEFAULT,
  FilmicToneCurvesHable,
  filmicToneCurvesHable,
  filmicToneCurvesHableInverse,
  filmicToneCurvesHablePartial,
  filmicToneCurvesLuminance,
  filmicToneCurvesPbrNeutral,
  filmicToneCurvesPbrNeutralInverse,
  filmicToneCurvesReinhard,
  filmicToneCurvesReinhardExtended,
  filmicToneCurvesReinhardExtendedInverse,
  filmicToneCurvesReinhardExtendedLuminance,
} from "./filmic-tone-curves.wgsl";

struct Case {
  color: vec3f, white: f32,
  curve: FilmicToneCurvesHable,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

fn evaluate(mode: u32, c: Case) -> vec4f {
  switch (mode) {
    case 0u: { return vec4f(filmicToneCurvesReinhard(c.color), 1.0); }
    case 1u: { return vec4f(filmicToneCurvesReinhardExtended(c.color, c.white), 1.0); }
    case 2u: { return vec4f(filmicToneCurvesReinhardExtendedLuminance(c.color, c.white), 1.0); }
    case 3u: { return vec4f(filmicToneCurvesReinhardExtendedInverse(c.color, c.white), 1.0); }
    case 4u: { return vec4f(filmicToneCurvesHablePartial(c.color, c.curve), 1.0); }
    case 5u: { return vec4f(filmicToneCurvesHable(c.color, c.curve), 1.0); }
    case 6u: { return vec4f(filmicToneCurvesHableInverse(c.color, c.curve), 1.0); }
    case 7u: { return vec4f(filmicToneCurvesPbrNeutral(c.color), 1.0); }
    case 8u: { return vec4f(filmicToneCurvesPbrNeutralInverse(c.color), 1.0); }
    case 9u: { return vec4f(filmicToneCurvesLuminance(c.color), 0.0, 0.0, 1.0); }
    case 11u: { return vec4f(filmicToneCurvesHable(c.color, FILMIC_TONE_CURVES_HABLE_DEFAULT), 1.0); }
    default: { return vec4f(0.0); }
  }
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let index = u32(floor(frag.x));
  if (probe.mode == 10u) {
    let k = batch.cases[0].curve;
    if (index == 0u) {
      return vec4f(k.shoulderStrength, k.linearStrength, k.linearAngle, k.toeStrength);
    }
    return vec4f(k.toeNumerator, k.toeDenominator, k.whitePoint, k.exposureBias);
  }
  return evaluate(probe.mode, batch.cases[index]);
}
