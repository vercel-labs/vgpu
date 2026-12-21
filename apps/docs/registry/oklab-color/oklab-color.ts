/**
 * Oklab and Oklch on the CPU: the TypeScript twins of `oklab-color.wgsl`, written from the contract
 * (Ottosson, "A perceptual color space for image processing", 2020), not from the shader, so the GPU
 * tests can compare the two. Doubles.
 *
 * Colours are linear sRGB (D65, not gamma-encoded), any real values; out-of-gamut colours are
 * converted, not clipped. Oklab L is 0 for black and 1 for the sRGB white, a runs green (-) to red (+),
 * b blue (-) to yellow (+). Oklch is (L, C, h): C = sqrt(a^2 + b^2), h = atan2(b, a) in radians, (-pi, pi].
 *
 *   lms  = M1 rgb,  lms' = cbrt(lms) (odd),  Lab = M2 lms'
 *   lms' = M2^-1 Lab,  lms = lms'^3,  rgb = M1^-1 lms   (the post's printed inverses)
 *
 * Every function throws a RangeError naming the argument when a vector is not three finite numbers or
 * a scalar is not finite, before computing anything.
 *
 * Notice: keep this block with the file. The matrices M1 and M2 and their inverses are those of Björn
 * Ottosson's post, https://bottosson.github.io/posts/oklab/, which offers its code in the public domain and
 * under the MIT license (https://bottosson.github.io/misc/License.txt). Used here under the MIT license:
 *
 * Copyright (c) 2020 Björn Ottosson
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial
 * portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
 * LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
 * NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
 * WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
 * SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

export type Vec3 = [number, number, number];

/** Linear sRGB to cone-like LMS (the post's M1 for linear sRGB). Rows sum to 1, so white maps to (1, 1, 1). */
const M1 = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
] as const;

/** Cube-rooted LMS to Lab (the post's M2). */
const M2 = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
] as const;

/** Lab to cube-rooted LMS (the post's printed inverse of M2). */
const M2_INVERSE = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548],
] as const;

/** LMS to linear sRGB (the post's printed inverse of M1). */
const M1_INVERSE = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701],
] as const;

type Matrix = readonly (readonly [number, number, number])[];

function multiply(m: Matrix, v: Vec3): Vec3 {
  return [
    m[0]![0] * v[0] + m[0]![1] * v[1] + m[0]![2] * v[2],
    m[1]![0] * v[0] + m[1]![1] * v[1] + m[1]![2] * v[2],
    m[2]![0] * v[0] + m[2]![1] * v[1] + m[2]![2] * v[2],
  ];
}

function checkVector(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    throw new RangeError(`${fn}: ${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

function checkNumber(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${fn}: ${name} must be a finite number, got ${String(value)}.`);
  }
  return value;
}

const cbrt = Math.cbrt;

/** The cube root of each component, odd: cbrt(-x) = -cbrt(x), cbrt(0) = 0. */
export function oklabCbrtCpu(x: Vec3): Vec3 {
  const v = checkVector('oklabCbrtCpu', 'x', x);
  return [cbrt(v[0]), cbrt(v[1]), cbrt(v[2])];
}

/** Linear sRGB to Oklab (L, a, b). */
export function oklabFromLinearSrgbCpu(rgb: Vec3): Vec3 {
  const v = checkVector('oklabFromLinearSrgbCpu', 'rgb', rgb);
  const lms = multiply(M1, v);
  return multiply(M2, [cbrt(lms[0]), cbrt(lms[1]), cbrt(lms[2])]);
}

/** Oklab (L, a, b) to linear sRGB; outside 0..1 when the colour is outside the sRGB gamut. */
export function linearSrgbFromOklabCpu(lab: Vec3): Vec3 {
  const v = checkVector('linearSrgbFromOklabCpu', 'lab', lab);
  const root = multiply(M2_INVERSE, v);
  return multiply(M1_INVERSE, [root[0] ** 3, root[1] ** 3, root[2] ** 3]);
}

/** Oklab (L, a, b) to Oklch (L, C, h), h in radians, (-pi, pi]; h = 0 when a = b = 0. */
export function oklchFromOklabCpu(lab: Vec3): Vec3 {
  const [l, a, b] = checkVector('oklchFromOklabCpu', 'lab', lab);
  const chroma = Math.hypot(a, b);
  return [l, chroma, chroma === 0 ? 0 : Math.atan2(b, a)];
}

/** Oklch (L, C, h), h in radians, to Oklab (L, a, b). */
export function oklabFromOklchCpu(lch: Vec3): Vec3 {
  const [l, c, h] = checkVector('oklabFromOklchCpu', 'lch', lch);
  return [l, c * Math.cos(h), c * Math.sin(h)];
}

/**
 * Two linear sRGB colours mixed in Oklab: `t` = 0 gives `start`, 1 gives `end`, values outside 0..1
 * extrapolate. Returns linear sRGB.
 */
export function oklabMixCpu(start: Vec3, end: Vec3, t: number): Vec3 {
  checkVector('oklabMixCpu', 'start', start);
  checkVector('oklabMixCpu', 'end', end);
  checkNumber('oklabMixCpu', 't', t);
  const a = oklabFromLinearSrgbCpu(start);
  const b = oklabFromLinearSrgbCpu(end);
  return linearSrgbFromOklabCpu([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

/**
 * The sRGB transfer function (IEC 61966-2-1), per channel: a display colour written as 0..1 values
 * (`#ff8800` is `[1, 0.533, 0]`) to the linear sRGB the other functions take. Odd outside 0..1.
 */
export function oklabLinearFromSrgb(encoded: Vec3): Vec3 {
  const v = checkVector('oklabLinearFromSrgb', 'encoded', encoded);
  const decode = (x: number) => {
    const m = Math.abs(x);
    return Math.sign(x) * (m <= 0.04045 ? m / 12.92 : ((m + 0.055) / 1.055) ** 2.4);
  };
  return [decode(v[0]), decode(v[1]), decode(v[2])];
}

/** The inverse of `oklabLinearFromSrgb`: linear sRGB to 0..1 display values, per channel. Odd outside 0..1. */
export function oklabSrgbFromLinear(linear: Vec3): Vec3 {
  const v = checkVector('oklabSrgbFromLinear', 'linear', linear);
  const encode = (x: number) => {
    const m = Math.abs(x);
    return Math.sign(x) * (m <= 0.0031308 ? m * 12.92 : 1.055 * m ** (1 / 2.4) - 0.055);
  };
  return [encode(v[0]), encode(v[1]), encode(v[2])];
}
