// Thin-film interference: the colours of soap bubbles, oil and anodised metal, from a thin transparent
// layer over a surface (Belcour, Barla, "A Practical Extension to Microfacet Theory for the Modeling of
// Varying Iridescence", SIGGRAPH 2017, section 3: the two-interface Airy summation). Pure primitive
// module: functions only, no uniforms, no bindings, no entry points.
//
// Conventions: light arrives from air (eta 1) at cosine `cosTheta` (0..1) onto a film of index `etaFilm`
// and `thickness` nanometres over a base of complex index etaBase + i kappaBase (kappa 0 for a
// dielectric; a base of eta 1, kappa 0 is a free film such as a soap bubble). Base indices are given at
// 650, 550 and 450 nm (r, g, b) and interpolated linearly in wavelength between them. Complex numbers are
// vec2f (re, im). Amplitude Fresnel coefficients for s and p polarisation:
//
//   r_s = (n_i c_i - n_j c_j) / (n_i c_i + n_j c_j),   r_p = (n_j c_i - n_i c_j) / (n_j c_i + n_i c_j)
//   delta = 4 pi etaFilm thickness cos(theta_film) / lambda
//   r = (r12 + r23 e^(i delta)) / (1 + r12 r23 e^(i delta)),  R(lambda) = (|r_s|^2 + |r_p|^2) / 2
//
// The RGB reflectance integrates R(lambda) over 380..780 nm with THIN_FILM_SAMPLES midpoint wavelengths
// against the CIE 1931 colour matching functions (the multi-lobe fit of Wyman, Sloan, Shirley 2013, with
// its MIT notice beside the coefficients), turns
// XYZ into linear sRGB and divides by the RGB of a flat spectrum, so a constant reflectance R gives
// (R, R, R). With 32 samples keep etaFilm * thickness under about 2000 nm: beyond it the wavelengths alias.

const THIN_FILM_PI: f32 = 3.141592653589793;

// Wavelengths per RGB evaluation, spread over 380..780 nm.
export const THIN_FILM_SAMPLES: u32 = 32u;

export fn thinFilmComplexMul(a: vec2f, b: vec2f) -> vec2f {
  return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

export fn thinFilmComplexDiv(a: vec2f, b: vec2f) -> vec2f {
  return vec2f(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b);
}

// The principal square root of a complex number. The larger of the two parts comes from a sum that does
// not cancel, the other from y / (2 larger), so neither loses digits near the real axis.
export fn thinFilmComplexSqrt(z: vec2f) -> vec2f {
  let r = length(z);
  if (r == 0.0) {
    return vec2f(0.0);
  }
  if (z.x >= 0.0) {
    let re = sqrt(0.5 * (r + z.x));
    return vec2f(re, z.y / (2.0 * re));
  }
  let im = select(1.0, -1.0, z.y < 0.0) * sqrt(0.5 * (r - z.x));
  return vec2f(z.y / (2.0 * im), im);
}

// The base index at a wavelength: linear between the values at 450 (b), 550 (g) and 650 nm (r), held
// beyond them.
export fn thinFilmBaseIndex(wavelength: f32, rgb: vec3f) -> f32 {
  let t = clamp((wavelength - 450.0) / 100.0, 0.0, 2.0);
  return select(mix(rgb.g, rgb.r, t - 1.0), mix(rgb.b, rgb.g, t), t < 1.0);
}

// The amplitude Fresnel coefficients (s in xy, p in zw) from a medium of index ni at cosine ci into a
// medium of complex index nj at complex cosine cj.
export fn thinFilmAmplitudes(ni: vec2f, ci: vec2f, nj: vec2f, cj: vec2f) -> vec4f {
  let a = thinFilmComplexMul(ni, ci);
  let b = thinFilmComplexMul(nj, cj);
  let c = thinFilmComplexMul(nj, ci);
  let d = thinFilmComplexMul(ni, cj);
  return vec4f(thinFilmComplexDiv(a - b, a + b), thinFilmComplexDiv(c - d, c + d));
}

// The reflectance R(lambda) of the air / film / base stack at one wavelength (nm), averaged over the two
// polarisations. 1 when the light cannot enter the film (total internal reflection, etaFilm < 1).
export fn thinFilmReflectance(wavelength: f32, cosTheta: f32, thickness: f32, etaFilm: f32, etaBase: f32, kappaBase: f32) -> f32 {
  let c1 = saturate(cosTheta);
  let sin2Film = (1.0 - c1 * c1) / (etaFilm * etaFilm);
  if (sin2Film >= 1.0) {
    return 1.0;
  }
  let c2 = sqrt(1.0 - sin2Film);
  let nBase = vec2f(etaBase, kappaBase);
  // cos(theta_base) = sqrt(1 - (etaFilm sin_film / nBase)^2), complex for a conductor.
  let ratio = thinFilmComplexDiv(vec2f(etaFilm, 0.0), nBase);
  let c3 = thinFilmComplexSqrt(vec2f(1.0, 0.0) - thinFilmComplexMul(thinFilmComplexMul(ratio, ratio), vec2f(sin2Film, 0.0)));
  let r12 = thinFilmAmplitudes(vec2f(1.0, 0.0), vec2f(c1, 0.0), vec2f(etaFilm, 0.0), vec2f(c2, 0.0));
  let r23 = thinFilmAmplitudes(vec2f(etaFilm, 0.0), vec2f(c2, 0.0), nBase, c3);
  let delta = 4.0 * THIN_FILM_PI * etaFilm * thickness * c2 / wavelength;
  let phase = vec2f(cos(delta), sin(delta));
  let one = vec2f(1.0, 0.0);
  let s23 = thinFilmComplexMul(r23.xy, phase);
  let p23 = thinFilmComplexMul(r23.zw, phase);
  let rs = thinFilmComplexDiv(r12.xy + s23, one + thinFilmComplexMul(r12.xy, s23));
  let rp = thinFilmComplexDiv(r12.zw + p23, one + thinFilmComplexMul(r12.zw, p23));
  return 0.5 * (dot(rs, rs) + dot(rp, rp));
}

// The colour matching function coefficients below (the multi-lobe fit of equation 4 and Table 1 of
// Wyman, Sloan, Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions",
// JCGT 2(2), 2013, https://jcgt.org/published/0002/02/01/) are copied unchanged from
// https://github.com/JournalOfComputerGraphicsTechniques/TEST-0002-02-01-Wyman-Sloan-Shirley
// (curves/multiLobeFit1931.cpp), under its licence:
//
// The MIT License (MIT)
//
// Copyright (c) 2013 JournalOfComputerGraphicsTechniques
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of
// this software and associated documentation files (the "Software"), to deal in
// the Software without restriction, including without limitation the rights to
// use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
// the Software, and to permit persons to whom the Software is furnished to do so,
// subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
// FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
// IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
// CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
fn thinFilmLobe(x: f32, mu: f32, inverseBelow: f32, inverseAbove: f32) -> f32 {
  let t = (x - mu) * select(inverseAbove, inverseBelow, x < mu);
  return exp(-0.5 * t * t);
}

// The CIE 1931 2-degree colour matching functions at a wavelength (nm), by the multi-lobe fit above:
// lobes of amplitude a, centre mu and inverse widths below and above mu.
export fn thinFilmColorMatching(wavelength: f32) -> vec3f {
  let x = 0.362 * thinFilmLobe(wavelength, 442.0, 0.0624, 0.0374) + 1.056 * thinFilmLobe(wavelength, 599.8, 0.0264, 0.0323)
    - 0.065 * thinFilmLobe(wavelength, 501.1, 0.0490, 0.0382);
  let y = 0.821 * thinFilmLobe(wavelength, 568.8, 0.0213, 0.0247) + 0.286 * thinFilmLobe(wavelength, 530.9, 0.0613, 0.0322);
  let z = 1.217 * thinFilmLobe(wavelength, 437.0, 0.0845, 0.0278) + 0.681 * thinFilmLobe(wavelength, 459.0, 0.0385, 0.0725);
  return vec3f(x, y, z);
}

// CIE XYZ to linear sRGB (D65 primaries).
export fn thinFilmXyzToRgb(xyz: vec3f) -> vec3f {
  return mat3x3f(
    vec3f(3.2404542, -0.9692660, 0.0556434),
    vec3f(-1.5371385, 1.8760108, -0.2040259),
    vec3f(-0.4985314, 0.0415560, 1.0572252),
  ) * xyz;
}

// The RGB reflectance of the stack: R(lambda) integrated against the colour matching functions over
// THIN_FILM_SAMPLES wavelengths, in linear sRGB, normalised so a flat spectrum R gives (R, R, R).
// etaBase and kappaBase are the base's index at (650, 550, 450) nm.
export fn thinFilmFresnel(cosTheta: f32, thickness: f32, etaFilm: f32, etaBase: vec3f, kappaBase: vec3f) -> vec3f {
  var xyz = vec3f(0.0);
  var flat = vec3f(0.0);
  for (var i = 0u; i < THIN_FILM_SAMPLES; i++) {
    let wavelength = 380.0 + 400.0 * (f32(i) + 0.5) / f32(THIN_FILM_SAMPLES);
    let cmf = thinFilmColorMatching(wavelength);
    let r = thinFilmReflectance(wavelength, cosTheta, thickness, etaFilm, thinFilmBaseIndex(wavelength, etaBase), thinFilmBaseIndex(wavelength, kappaBase));
    xyz += r * cmf;
    flat += cmf;
  }
  return thinFilmXyzToRgb(xyz) / thinFilmXyzToRgb(flat);
}
