// Tone curves: linear scene radiance (already multiplied by the exposure) to linear display values.
// Encode the result to sRGB afterwards (or draw into an `-srgb` target). Negative channels are taken
// as 0. No bindings: import the functions you need, or copy one and edit it.
//
//   Reinhard, Stark, Shirley, Ferwerda, "Photographic Tone Reproduction for Digital Images", 2002:
//     simple (eq. 3)    L / (1 + L)
//     extended (eq. 4)  L (1 + L / W^2) / (1 + L), white W > 0 maps to 1
//   Hable, "Filmic Tonemapping Operators", 2010:
//     f(x) = (x (A x + C B) + D E) / (x (A x + B) + D F) - E / F; curve(L) = f(b L) / f(W)
//   PBR Neutral specification, 2024 (written from its equations): F90 = 0.04, Ks = 0.76, Kd = 0.15
//
// The inverses take display values clamped to 0..1 and return the radiance that maps to them.

/** Rec. 709 luminance weights: the colour space the curves assume. */
export const FILMIC_TONE_CURVES_LUMINANCE = vec3f(0.2126, 0.7152, 0.0722);
/** PBR Neutral: Fresnel at normal incidence the curve offsets by. */
export const FILMIC_TONE_CURVES_PBR_NEUTRAL_F90: f32 = 0.04;
/** PBR Neutral: the peak above which highlights are compressed, 0.8 - F90. */
export const FILMIC_TONE_CURVES_PBR_NEUTRAL_START: f32 = 0.76;
/** PBR Neutral: how fast compressed highlights go to white. */
export const FILMIC_TONE_CURVES_PBR_NEUTRAL_DESATURATION: f32 = 0.15;

/** The parameters of Hable's filmic curve. Build it with `filmicToneCurvesHableUniform` (32 bytes). */
export struct FilmicToneCurvesHable {
  shoulderStrength: f32, // A
  linearStrength: f32,   // B
  linearAngle: f32,      // C
  toeStrength: f32,      // D
  toeNumerator: f32,     // E
  toeDenominator: f32,   // F
  whitePoint: f32,       // W, after the exposure bias
  exposureBias: f32,     // b, multiplies the input
}

/** The constants of Hable's post, with its exposure bias of 2: use it when you need no uniform. */
export const FILMIC_TONE_CURVES_HABLE_DEFAULT = FilmicToneCurvesHable(0.15, 0.5, 0.1, 0.2, 0.02, 0.3, 11.2, 2.0);

/** Rec. 709 luminance of a linear colour. */
export fn filmicToneCurvesLuminance(color: vec3f) -> f32 {
  return dot(color, FILMIC_TONE_CURVES_LUMINANCE);
}

/** Reinhard's simple curve per channel: never reaches 1. */
export fn filmicToneCurvesReinhard(color: vec3f) -> vec3f {
  let l = max(color, vec3f(0.0));
  return l / (1.0 + l);
}

/** Reinhard's extended curve per channel: `white` maps to 1, values above it go above 1. */
export fn filmicToneCurvesReinhardExtended(color: vec3f, white: f32) -> vec3f {
  let l = max(color, vec3f(0.0));
  return l * (1.0 + l / (white * white)) / (1.0 + l);
}

/** Reinhard's extended curve on the luminance, keeping channel ratios; black stays black. */
export fn filmicToneCurvesReinhardExtendedLuminance(color: vec3f, white: f32) -> vec3f {
  let c = max(color, vec3f(0.0));
  let y = filmicToneCurvesLuminance(c);
  if (y <= 0.0) {
    return vec3f(0.0);
  }
  return c * ((1.0 + y / (white * white)) / (1.0 + y));
}

/** The inverse of `filmicToneCurvesReinhardExtended`: display values in 0..1 back to 0..white. */
export fn filmicToneCurvesReinhardExtendedInverse(mapped: vec3f, white: f32) -> vec3f {
  let y = saturate(mapped);
  let w2 = white * white;
  let b = y - 1.0;
  // (W^2 / 2)(b + sqrt(b^2 + 4y/W^2)) written as 2y / (sqrt(b^2 + 4y/W^2) - b): the same root without
  // the cancellation of b + sqrt(...) near black, where b is near -1.
  return 2.0 * y / (sqrt(b * b + 4.0 * y / w2) - b);
}

/** Hable's f(x) per channel, before the division by f(W). */
export fn filmicToneCurvesHablePartial(x: vec3f, curve: FilmicToneCurvesHable) -> vec3f {
  let a = curve.shoulderStrength;
  let b = curve.linearStrength;
  let numerator = x * (a * x + curve.linearAngle * b) + curve.toeStrength * curve.toeNumerator;
  let denominator = x * (a * x + b) + curve.toeStrength * curve.toeDenominator;
  return numerator / denominator - curve.toeNumerator / curve.toeDenominator;
}

/**
 * Hable's filmic curve per channel: f(b L) / f(W), so L = W / b maps to 1. In f32, D E / D F - E / F
 * does not cancel exactly: black gives about 6e-9 instead of 0.
 */
export fn filmicToneCurvesHable(color: vec3f, curve: FilmicToneCurvesHable) -> vec3f {
  let l = max(color, vec3f(0.0));
  let white = filmicToneCurvesHablePartial(vec3f(curve.whitePoint), curve).x;
  return filmicToneCurvesHablePartial(curve.exposureBias * l, curve) / white;
}

/** The inverse of `filmicToneCurvesHable`: display values in 0..1 back to 0..W / b. */
export fn filmicToneCurvesHableInverse(mapped: vec3f, curve: FilmicToneCurvesHable) -> vec3f {
  let white = filmicToneCurvesHablePartial(vec3f(curve.whitePoint), curve).x;
  let y = saturate(mapped);
  let z = y * white + curve.toeNumerator / curve.toeDenominator;
  // A (z - 1) x^2 + B (z - C) x + D (z F - E) = 0 has one root >= 0; each form is used where it
  // does not cancel. z F - E = y f(W) F exactly, written so near black keeps its digits.
  let qa = curve.shoulderStrength * (z - 1.0);
  let qb = curve.linearStrength * (z - curve.linearAngle);
  let qc = curve.toeStrength * curve.toeDenominator * white * y;
  let root = sqrt(max(qb * qb - 4.0 * qa * qc, vec3f(0.0)));
  let x = select((-qb - root) / (2.0 * qa), 2.0 * qc / (root - qb), qb <= vec3f(0.0));
  return max(x, vec3f(0.0)) / curve.exposureBias;
}

/** PBR Neutral's offset: the dark end lifted, `x - x^2 / (4 F90)` below 2 F90, F90 above. */
export fn filmicToneCurvesPbrNeutralOffset(minimum: f32) -> f32 {
  let f90 = FILMIC_TONE_CURVES_PBR_NEUTRAL_F90;
  return select(f90, minimum - minimum * minimum / (4.0 * f90), minimum <= 2.0 * f90);
}

/** PBR Neutral: hue kept; peaks above 0.76 are compressed and desaturated towards white. */
export fn filmicToneCurvesPbrNeutral(color: vec3f) -> vec3f {
  let c = max(color, vec3f(0.0));
  let shifted = c - filmicToneCurvesPbrNeutralOffset(min(c.r, min(c.g, c.b)));
  let peak = max(shifted.r, max(shifted.g, shifted.b));
  let start = FILMIC_TONE_CURVES_PBR_NEUTRAL_START;
  if (peak <= start) {
    return shifted;
  }
  let d = 1.0 - start;
  let newPeak = 1.0 - d * d / (peak + 1.0 - 2.0 * start);
  let g = 1.0 / (FILMIC_TONE_CURVES_PBR_NEUTRAL_DESATURATION * (peak - newPeak) + 1.0);
  return shifted * (newPeak / peak * g) + vec3f(newPeak * (1.0 - g));
}

/** The inverse of `filmicToneCurvesPbrNeutral`, for display values clamped to 0..0.9999. */
export fn filmicToneCurvesPbrNeutralInverse(mapped: vec3f) -> vec3f {
  let o = clamp(mapped, vec3f(0.0), vec3f(0.9999));
  let top = max(o.r, max(o.g, o.b));
  let start = FILMIC_TONE_CURVES_PBR_NEUTRAL_START;
  var shifted = o;
  if (top > start) {
    let d = 1.0 - start;
    let peak = d * d / (1.0 - top) - 1.0 + 2.0 * start;
    let g = 1.0 / (FILMIC_TONE_CURVES_PBR_NEUTRAL_DESATURATION * (peak - top) + 1.0);
    shifted = (o - vec3f(top * (1.0 - g))) * (peak / (top * g));
  }
  // min(c - f) = x - f(x): x - F90 above F90, x^2 / (4 F90) below it.
  let f90 = FILMIC_TONE_CURVES_PBR_NEUTRAL_F90;
  let m = max(min(shifted.r, min(shifted.g, shifted.b)), 0.0);
  let x = select(sqrt(4.0 * f90 * m), m + f90, m > f90);
  return max(shifted + (x - m), vec3f(0.0));
}
