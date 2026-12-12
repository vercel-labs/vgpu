/**
 * Tone curves on the CPU, and the uniform builder of `FilmicToneCurvesHable`. The same formulas as
 * `filmic-tone-curves.wgsl`, written from the contract (the papers' equations), not from the shader,
 * so the two can be compared. Doubles.
 *
 * Every curve takes linear scene radiance, already multiplied by the caller's exposure, and returns
 * linear display values (encode them to sRGB afterwards). Negative channels are taken as 0.
 *
 *   Reinhard (Reinhard et al. 2002, eq. 3):           L / (1 + L)
 *   extended Reinhard (eq. 4), white W > 0:           L (1 + L / W^2) / (1 + L); maps W to 1
 *     on luminance Y = 0.2126 R + 0.7152 G + 0.0722 B: colour * Ld(Y) / Y
 *     inverse on [0, 1]:                              L = 2 y / (sqrt((y - 1)^2 + 4 y / W^2) - (y - 1))
 *                                                     (= (W^2 / 2) (y - 1 + sqrt(...)), without its cancellation)
 *   Hable filmic (Hable 2010), constants A..F, white W, exposure bias b:
 *     f(x) = (x (A x + C B) + D E) / (x (A x + B) + D F) - E / F
 *     curve(L) = f(b L) / f(W); maps L = W / b to 1
 *     inverse on [0, 1]: z = y f(W) + E / F, the root x >= 0 of
 *       A (z - 1) x^2 + B (z - C) x + D F f(W) y = 0 (D (z F - E) rewritten), then L = x / b
 *   PBR Neutral (2024 specification), F90 = 0.04, Ks = 0.8 - F90, Kd = 0.15:
 *     x = min(R, G, B); f = x - x^2 / (4 F90) when x <= 2 F90, else F90
 *     p = max(c - f); when p <= Ks the result is c - f
 *     else pn = 1 - (1 - Ks)^2 / (p + 1 - 2 Ks), g = 1 / (Kd (p - pn) + 1),
 *       result (c - f) (pn / p) g + pn (1 - g)
 *     inverse on [0, 1): the steps above undone (max(result) = pn when p > Ks)
 */

export type Vec3 = [number, number, number];

/** The parameters of Hable's filmic curve: the TypeScript form of `FilmicToneCurvesHable`. */
export interface FilmicToneCurvesHableOptions {
  /** A: how fast the shoulder rolls off. */
  shoulderStrength: number;
  /** B: strength of the linear middle. */
  linearStrength: number;
  /** C: angle of the linear middle. */
  linearAngle: number;
  /** D: strength of the toe. */
  toeStrength: number;
  /** E: numerator of the toe angle. */
  toeNumerator: number;
  /** F: denominator of the toe angle. */
  toeDenominator: number;
  /** W: the linear value (after `exposureBias`) shown as white. */
  whitePoint: number;
  /** b: multiplies the input before the curve. */
  exposureBias: number;
}

/** The constants of Hable's post (2010), with its exposure bias of 2. */
export const FILMIC_TONE_CURVES_HABLE_DEFAULTS: Readonly<FilmicToneCurvesHableOptions> = Object.freeze({
  shoulderStrength: 0.15,
  linearStrength: 0.5,
  linearAngle: 0.1,
  toeStrength: 0.2,
  toeNumerator: 0.02,
  toeDenominator: 0.3,
  whitePoint: 11.2,
  exposureBias: 2,
});

/** Rec. 709 luminance weights, the colour space the curves assume. */
export const FILMIC_TONE_CURVES_LUMINANCE: Readonly<Vec3> = Object.freeze([0.2126, 0.7152, 0.0722]) as Readonly<Vec3>;

const PBR_NEUTRAL_F90 = 0.04;
const PBR_NEUTRAL_START = 0.8 - PBR_NEUTRAL_F90;
const PBR_NEUTRAL_DESATURATION = 0.15;

const fail = (fn: string, message: string): never => {
  throw new RangeError(`${fn}: ${message}`);
};

function checkNumber(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(fn, `${name} must be a finite number, got ${String(value)}.`);
  return value as number;
}

function checkColor(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) fail(fn, `${name} must be three numbers, got ${JSON.stringify(value)}.`);
  const color = value as unknown[];
  return [checkNumber(fn, `${name}[0]`, color[0]), checkNumber(fn, `${name}[1]`, color[1]), checkNumber(fn, `${name}[2]`, color[2])];
}

function checkWhite(fn: string, white: unknown): number {
  const w = checkNumber(fn, 'white', white);
  // The shader divides by W^2 in f32: below 1e-18 that is 0.
  if (Math.fround(w * w) <= 0) fail(fn, `white must be above 0, got ${w}.`);
  return w;
}

/**
 * Evaluates `partial` at the shader's own rounding of the curve: f(W) of the default curve is near
 * 0.725, so a valid curve keeps it well away from 0. Throws when it is not positive.
 */
function hablePartialScalar(x: number, c: FilmicToneCurvesHableOptions): number {
  const a = c.shoulderStrength;
  const b = c.linearStrength;
  return (x * (a * x + c.linearAngle * b) + c.toeStrength * c.toeNumerator) / (x * (a * x + b) + c.toeStrength * c.toeDenominator) - c.toeNumerator / c.toeDenominator;
}

/**
 * The `FilmicToneCurvesHable` uniform for `set()`: the defaults overridden by `options`. Throws a
 * `RangeError` naming the field, and returns nothing, for a curve the shader cannot evaluate: a
 * parameter that is not finite or not above 0, or a curve that does not rise from 0 to 1 at white.
 */
export function filmicToneCurvesHableUniform(options: Partial<FilmicToneCurvesHableOptions> = {}): FilmicToneCurvesHableOptions {
  const fn = 'filmicToneCurvesHableUniform';
  const d = FILMIC_TONE_CURVES_HABLE_DEFAULTS;
  const curve: FilmicToneCurvesHableOptions = {
    shoulderStrength: checkNumber(fn, 'shoulderStrength', options.shoulderStrength ?? d.shoulderStrength),
    linearStrength: checkNumber(fn, 'linearStrength', options.linearStrength ?? d.linearStrength),
    linearAngle: checkNumber(fn, 'linearAngle', options.linearAngle ?? d.linearAngle),
    toeStrength: checkNumber(fn, 'toeStrength', options.toeStrength ?? d.toeStrength),
    toeNumerator: checkNumber(fn, 'toeNumerator', options.toeNumerator ?? d.toeNumerator),
    toeDenominator: checkNumber(fn, 'toeDenominator', options.toeDenominator ?? d.toeDenominator),
    whitePoint: checkNumber(fn, 'whitePoint', options.whitePoint ?? d.whitePoint),
    exposureBias: checkNumber(fn, 'exposureBias', options.exposureBias ?? d.exposureBias),
  };
  for (const key of Object.keys(curve) as (keyof FilmicToneCurvesHableOptions)[]) {
    if (!(curve[key] > 0)) fail(fn, `${key} must be above 0, got ${curve[key]}.`);
  }
  if (!(curve.linearAngle < 1)) fail(fn, `linearAngle must be below 1, got ${curve.linearAngle}.`);
  if (!(curve.toeNumerator < curve.toeDenominator)) {
    fail(fn, `toeNumerator must be below toeDenominator, got ${curve.toeNumerator} and ${curve.toeDenominator}.`);
  }
  const whiteValue = hablePartialScalar(curve.whitePoint, curve);
  if (!(whiteValue > 1e-4)) fail(fn, `whitePoint ${curve.whitePoint} gives a curve value of ${whiteValue} at white; it must be above 1e-4.`);
  // The curve must rise from 0 to f(W): its slope at 0, (C B D F - B D E) / (D F)^2, must be positive,
  // which with the checks above is C F > E.
  if (!(curve.linearAngle * curve.toeDenominator > curve.toeNumerator)) {
    fail(fn, `linearAngle * toeDenominator must be above toeNumerator, got ${curve.linearAngle * curve.toeDenominator} and ${curve.toeNumerator}.`);
  }
  return curve;
}

// --- CPU twins ---------------------------------------------------------------------------------

const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);
const positive = (color: Vec3): Vec3 => [Math.max(color[0], 0), Math.max(color[1], 0), Math.max(color[2], 0)];
const map3 = (color: Vec3, f: (x: number) => number): Vec3 => [f(color[0]), f(color[1]), f(color[2])];

/** Rec. 709 luminance of a linear colour (negative channels count as they are). */
export function filmicToneCurvesLuminanceCpu(color: Vec3): number {
  const w = FILMIC_TONE_CURVES_LUMINANCE;
  return w[0] * color[0] + w[1] * color[1] + w[2] * color[2];
}

/** Reinhard's simple curve per channel, `L / (1 + L)`: never reaches 1. */
export function filmicToneCurvesReinhardCpu(color: Vec3): Vec3 {
  return map3(positive(checkColor('filmicToneCurvesReinhardCpu', 'color', color)), (l) => l / (1 + l));
}

function reinhardExtendedScalar(l: number, w: number): number {
  return (l * (1 + l / (w * w))) / (1 + l);
}

/** Reinhard's extended curve per channel: `white` maps to 1, values above it go above 1. */
export function filmicToneCurvesReinhardExtendedCpu(color: Vec3, white: number): Vec3 {
  const fn = 'filmicToneCurvesReinhardExtendedCpu';
  const w = checkWhite(fn, white);
  return map3(positive(checkColor(fn, 'color', color)), (l) => reinhardExtendedScalar(l, w));
}

/**
 * Reinhard's extended curve on the luminance, the colour scaled by `Ld / Y`: keeps the ratios
 * between channels, so a bright saturated colour can leave 0..1. Black (Y <= 0) stays black.
 */
export function filmicToneCurvesReinhardExtendedLuminanceCpu(color: Vec3, white: number): Vec3 {
  const fn = 'filmicToneCurvesReinhardExtendedLuminanceCpu';
  const w = checkWhite(fn, white);
  const c = positive(checkColor(fn, 'color', color));
  const y = filmicToneCurvesLuminanceCpu(c);
  if (y <= 0) return [0, 0, 0];
  const scale = reinhardExtendedScalar(y, w) / y;
  return [c[0] * scale, c[1] * scale, c[2] * scale];
}

/** The inverse of the per-channel extended curve: display values clamped to 0..1 back to 0..white. */
export function filmicToneCurvesReinhardExtendedInverseCpu(mapped: Vec3, white: number): Vec3 {
  const fn = 'filmicToneCurvesReinhardExtendedInverseCpu';
  const w = checkWhite(fn, white);
  const w2 = w * w;
  return map3(checkColor(fn, 'mapped', mapped), (value) => {
    const y = clamp01(value);
    // The root (W^2 / 2)(y - 1 + sqrt(...)) written without its cancellation near black.
    return (2 * y) / (Math.sqrt((y - 1) * (y - 1) + (4 * y) / w2) - (y - 1));
  });
}

/** Hable's `f(x)` per channel, before the division by `f(W)`. */
export function filmicToneCurvesHablePartialCpu(x: Vec3, curve: FilmicToneCurvesHableOptions): Vec3 {
  const c = filmicToneCurvesHableUniform(curve);
  return map3(checkColor('filmicToneCurvesHablePartialCpu', 'x', x), (v) => hablePartialScalar(v, c));
}

/** Hable's filmic curve per channel: `f(b L) / f(W)`; `L = W / b` maps to 1. */
export function filmicToneCurvesHableCpu(color: Vec3, curve: FilmicToneCurvesHableOptions = FILMIC_TONE_CURVES_HABLE_DEFAULTS): Vec3 {
  const c = filmicToneCurvesHableUniform(curve);
  const whiteValue = hablePartialScalar(c.whitePoint, c);
  return map3(positive(checkColor('filmicToneCurvesHableCpu', 'color', color)), (l) => hablePartialScalar(c.exposureBias * l, c) / whiteValue);
}

/** The inverse of Hable's curve: display values clamped to 0..1 back to 0..W / b. */
export function filmicToneCurvesHableInverseCpu(mapped: Vec3, curve: FilmicToneCurvesHableOptions = FILMIC_TONE_CURVES_HABLE_DEFAULTS): Vec3 {
  const c = filmicToneCurvesHableUniform(curve);
  const whiteValue = hablePartialScalar(c.whitePoint, c);
  const A = c.shoulderStrength;
  const B = c.linearStrength;
  return map3(checkColor('filmicToneCurvesHableInverseCpu', 'mapped', mapped), (value) => {
    const y = clamp01(value);
    const z = y * whiteValue + c.toeNumerator / c.toeDenominator;
    const qa = A * (z - 1);
    const qb = B * (z - c.linearAngle);
    // z F - E = y f(W) F.
    const qc = c.toeStrength * c.toeDenominator * whiteValue * y;
    // qa < 0 and qc >= 0 on 0..1, so the roots have opposite signs (or one is 0): the one >= 0 is
    // (-qb - sqrt(D)) / (2 qa) = 2 qc / (-qb + sqrt(D)); each form is used where it does not cancel.
    const root = Math.sqrt(Math.max(qb * qb - 4 * qa * qc, 0));
    const x = qb <= 0 ? (2 * qc) / (root - qb) : (-qb - root) / (2 * qa);
    return Math.max(x, 0) / c.exposureBias;
  });
}

/** PBR Neutral: hue kept, highlights compressed above 0.76 and desaturated towards white. */
export function filmicToneCurvesPbrNeutralCpu(color: Vec3): Vec3 {
  const c = positive(checkColor('filmicToneCurvesPbrNeutralCpu', 'color', color));
  const x = Math.min(c[0], c[1], c[2]);
  const offset = x <= 2 * PBR_NEUTRAL_F90 ? x - (x * x) / (4 * PBR_NEUTRAL_F90) : PBR_NEUTRAL_F90;
  const shifted: Vec3 = [c[0] - offset, c[1] - offset, c[2] - offset];
  const peak = Math.max(...shifted);
  if (peak <= PBR_NEUTRAL_START) return shifted;
  const d = 1 - PBR_NEUTRAL_START;
  const newPeak = 1 - (d * d) / (peak + 1 - 2 * PBR_NEUTRAL_START);
  const g = 1 / (PBR_NEUTRAL_DESATURATION * (peak - newPeak) + 1);
  return map3(shifted, (v) => v * (newPeak / peak) * g + newPeak * (1 - g));
}

/**
 * The inverse of PBR Neutral, for display values clamped to 0..0.9999 (1 is reached only at
 * infinity). Exact on what `filmicToneCurvesPbrNeutralCpu` returns.
 */
export function filmicToneCurvesPbrNeutralInverseCpu(mapped: Vec3): Vec3 {
  const o = map3(checkColor('filmicToneCurvesPbrNeutralInverseCpu', 'mapped', mapped), (v) => Math.min(Math.max(v, 0), 0.9999));
  const top = Math.max(...o);
  let shifted: Vec3 = o;
  if (top > PBR_NEUTRAL_START) {
    const d = 1 - PBR_NEUTRAL_START;
    const newPeak = top;
    const peak = (d * d) / (1 - newPeak) - 1 + 2 * PBR_NEUTRAL_START;
    const g = 1 / (PBR_NEUTRAL_DESATURATION * (peak - newPeak) + 1);
    shifted = map3(o, (v) => ((v - newPeak * (1 - g)) * peak) / (newPeak * g));
  }
  // min(c - f) = x - f(x): x - 0.04 above 0.04, x^2 / 0.16 below it.
  const m = Math.max(Math.min(...shifted), 0);
  const x = m > PBR_NEUTRAL_F90 ? m + PBR_NEUTRAL_F90 : Math.sqrt(4 * PBR_NEUTRAL_F90 * m);
  const offset = x - m;
  return map3(shifted, (v) => Math.max(v + offset, 0));
}
