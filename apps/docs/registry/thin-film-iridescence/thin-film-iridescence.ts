/**
 * Thin-film interference (Belcour, Barla, "A Practical Extension to Microfacet Theory for the Modeling
 * of Varying Iridescence", SIGGRAPH 2017, section 3): the CPU twins of `thin-film-iridescence.wgsl`,
 * written from the contract with a small complex type. Doubles.
 *
 *   r_s = (n_i c_i - n_j c_j) / (n_i c_i + n_j c_j),  r_p = (n_j c_i - n_i c_j) / (n_j c_i + n_i c_j)
 *   delta = 4 pi etaFilm thickness cos(theta_film) / lambda
 *   r = (r12 + r23 e^(i delta)) / (1 + r12 r23 e^(i delta)),  R = (|r_s|^2 + |r_p|^2) / 2
 *   rgb = M (sum R(lambda) cmf(lambda)) / M (sum cmf(lambda)), midpoint wavelengths over 380..780 nm
 *
 * `thinFilmFresnelCpu(..., samples)` takes the wavelength count, so a test can compare the shader's 32
 * with a dense integral.
 */
export type Vec3 = [number, number, number];

/** Wavelengths of the shader's RGB evaluation (THIN_FILM_SAMPLES). */
export const THIN_FILM_SAMPLES = 32;

type Complex = [number, number];
const add = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const abs2 = (a: Complex) => a[0] * a[0] + a[1] * a[1];
/** The principal square root of a complex number [re, im]. */
export function thinFilmComplexSqrtCpu(z: [number, number]): [number, number] {
  return csqrt(z);
}

/** a / b for complex numbers [re, im]. */
export function thinFilmComplexDivCpu(a: [number, number], b: [number, number]): [number, number] {
  return div(a, b);
}

function csqrt(z: Complex): Complex {
  const r = Math.hypot(z[0], z[1]);
  const re = Math.sqrt(Math.max(0, (r + z[0]) / 2));
  const im = Math.sqrt(Math.max(0, (r - z[0]) / 2));
  return [re, z[1] < 0 ? -im : im];
}

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function finite(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(fn, `${name} must be a finite number, got ${String(value)}.`);
  return value;
}

function triple(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    fail(fn, `${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

/** The base index at a wavelength, linear between 450 (b), 550 (g) and 650 nm (r), held beyond. */
export function thinFilmBaseIndexCpu(wavelength: number, rgb: Vec3): number {
  if (wavelength <= 450) return rgb[2];
  if (wavelength >= 650) return rgb[0];
  return wavelength < 550 ? rgb[2] + ((rgb[1] - rgb[2]) * (wavelength - 450)) / 100 : rgb[1] + ((rgb[0] - rgb[1]) * (wavelength - 550)) / 100;
}

function amplitudes(ni: Complex, ci: Complex, nj: Complex, cj: Complex): [Complex, Complex] {
  const a = mul(ni, ci);
  const b = mul(nj, cj);
  const c = mul(nj, ci);
  const d = mul(ni, cj);
  return [div(sub(a, b), add(a, b)), div(sub(c, d), add(c, d))];
}

/** R(lambda) of the air / film / base stack, averaged over s and p; 1 under total internal reflection. */
export function thinFilmReflectanceCpu(wavelength: number, cosTheta: number, thickness: number, etaFilm: number, etaBase: number, kappaBase: number): number {
  const fn = 'thinFilmReflectanceCpu';
  const lambda = finite(fn, 'wavelength', wavelength);
  if (lambda <= 0) fail(fn, `wavelength must be above 0, got ${lambda}.`);
  const c1 = Math.min(Math.max(finite(fn, 'cosTheta', cosTheta), 0), 1);
  const d = finite(fn, 'thickness', thickness);
  if (d < 0) fail(fn, `thickness must be 0 or more, got ${d}.`);
  const n2 = finite(fn, 'etaFilm', etaFilm);
  if (n2 <= 0) fail(fn, `etaFilm must be above 0, got ${n2}.`);
  const n3: Complex = [finite(fn, 'etaBase', etaBase), finite(fn, 'kappaBase', kappaBase)];
  const sin2Film = (1 - c1 * c1) / (n2 * n2);
  if (sin2Film >= 1) return 1;
  const c2 = Math.sqrt(1 - sin2Film);
  // Snell with a complex index: n2 sin2 = n3 sin3, so cos3 = sqrt(1 - (n2 / n3)^2 sin2^2).
  const ratio = div([n2, 0], n3);
  const c3 = csqrt(sub([1, 0], mul(mul(ratio, ratio), [sin2Film, 0])));
  const [s12, p12] = amplitudes([1, 0], [c1, 0], [n2, 0], [c2, 0]);
  const [s23, p23] = amplitudes([n2, 0], [c2, 0], n3, c3);
  const delta = (4 * Math.PI * n2 * d * c2) / lambda;
  const phase: Complex = [Math.cos(delta), Math.sin(delta)];
  const airy = (r12: Complex, r23: Complex) => {
    const shifted = mul(r23, phase);
    return abs2(div(add(r12, shifted), add([1, 0], mul(r12, shifted))));
  };
  return 0.5 * (airy(s12, s23) + airy(p12, p23));
}

/*
 * The colour matching function coefficients below (the multi-lobe fit of equation 4 and Table 1 of
 * Wyman, Sloan, Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions",
 * JCGT 2(2), 2013, https://jcgt.org/published/0002/02/01/) are copied unchanged from
 * https://github.com/JournalOfComputerGraphicsTechniques/TEST-0002-02-01-Wyman-Sloan-Shirley
 * (curves/multiLobeFit1931.cpp), under its licence:
 *
 * The MIT License (MIT)
 *
 * Copyright (c) 2013 JournalOfComputerGraphicsTechniques
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 * the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
 * FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
const lobe = (x: number, mu: number, inverseBelow: number, inverseAbove: number) => Math.exp(-0.5 * ((x - mu) * (x < mu ? inverseBelow : inverseAbove)) ** 2);

/** CIE 1931 colour matching functions, the multi-lobe fit above (equation 4, Table 1). */
export function thinFilmColorMatchingCpu(wavelength: number): Vec3 {
  const l = wavelength;
  return [
    0.362 * lobe(l, 442.0, 0.0624, 0.0374) + 1.056 * lobe(l, 599.8, 0.0264, 0.0323) - 0.065 * lobe(l, 501.1, 0.049, 0.0382),
    0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322),
    1.217 * lobe(l, 437.0, 0.0845, 0.0278) + 0.681 * lobe(l, 459.0, 0.0385, 0.0725),
  ];
}

/** XYZ to linear sRGB. */
export function thinFilmXyzToRgbCpu([x, y, z]: Vec3): Vec3 {
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
}

/** The RGB reflectance: R(lambda) against the colour matching functions over `samples` wavelengths, normalised by a flat spectrum. */
export function thinFilmFresnelCpu(cosTheta: number, thickness: number, etaFilm: number, etaBase: Vec3, kappaBase: Vec3, samples = THIN_FILM_SAMPLES): Vec3 {
  const fn = 'thinFilmFresnelCpu';
  const eta = triple(fn, 'etaBase', etaBase);
  const kappa = triple(fn, 'kappaBase', kappaBase);
  if (!Number.isInteger(samples) || samples < 1 || samples > 100000) fail(fn, `samples must be an integer from 1 to 100000, got ${String(samples)}.`);
  const xyz: Vec3 = [0, 0, 0];
  const flat: Vec3 = [0, 0, 0];
  for (let i = 0; i < samples; i++) {
    const lambda = 380 + (400 * (i + 0.5)) / samples;
    const cmf = thinFilmColorMatchingCpu(lambda);
    const r = thinFilmReflectanceCpu(lambda, cosTheta, thickness, etaFilm, thinFilmBaseIndexCpu(lambda, eta), thinFilmBaseIndexCpu(lambda, kappa));
    for (let k = 0; k < 3; k++) {
      xyz[k] += r * cmf[k]!;
      flat[k] += cmf[k]!;
    }
  }
  const rgb = thinFilmXyzToRgbCpu(xyz);
  const white = thinFilmXyzToRgbCpu(flat);
  return [rgb[0] / white[0], rgb[1] / white[1], rgb[2] / white[2]];
}
