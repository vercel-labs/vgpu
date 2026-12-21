// Oklab and Oklch colour conversions (Ottosson, "A perceptual color space for image processing", 2020,
// https://bottosson.github.io/posts/oklab/; the post's matrices are public domain or MIT).
// Pure primitive module: functions only, no uniforms, no bindings, no entry points.
//
// Colours are LINEAR sRGB (D65, not gamma-encoded), any real values: out-of-gamut colours are
// converted, not clipped. Oklab L is 0 for black and 1 for the sRGB white; a runs green (-) to red (+),
// b blue (-) to yellow (+). Oklch is (L, C, h) with C = sqrt(a^2 + b^2) and h = atan2(b, a) in
// RADIANS, (-pi, pi]; h = 0 when a = b = 0.
//
//   lms  = M1 rgb,   lms' = cbrt(lms) (odd),   Lab = M2 lms'
//   lms' = M2^-1 Lab,   lms = lms'^3,   rgb = M1^-1 lms          (the post's printed inverses)
//
// Matrices are written as rows; each product is three dot products.
//
// Notice: keep this block with the file. The matrices M1 and M2 and their inverses are those of Björn
// Ottosson's post, https://bottosson.github.io/posts/oklab/, which offers its code in the public domain and
// under the MIT license (https://bottosson.github.io/misc/License.txt). Used here under the MIT license:
//
// Copyright (c) 2020 Björn Ottosson
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
// associated documentation files (the "Software"), to deal in the Software without restriction,
// including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
// and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
// subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
// LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
// WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
// SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

// Cube root of each component, odd: cbrt(-x) = -cbrt(x) and cbrt(0) = 0 (pow alone is undefined for
// a base <= 0).
export fn oklabCbrt(x: vec3f) -> vec3f {
  let root = pow(abs(x), vec3f(1.0 / 3.0));
  return select(sign(x) * root, vec3f(0.0), x == vec3f(0.0));
}

// Linear sRGB to Oklab (L, a, b).
export fn oklabFromLinearSrgb(rgb: vec3f) -> vec3f {
  let lms = vec3f(
    dot(vec3f(0.4122214708, 0.5363325363, 0.0514459929), rgb),
    dot(vec3f(0.2119034982, 0.6806995451, 0.1073969566), rgb),
    dot(vec3f(0.0883024619, 0.2817188376, 0.6299787005), rgb),
  );
  let root = oklabCbrt(lms);
  return vec3f(
    dot(vec3f(0.2104542553, 0.7936177850, -0.0040720468), root),
    dot(vec3f(1.9779984951, -2.4285922050, 0.4505937099), root),
    dot(vec3f(0.0259040371, 0.7827717662, -0.8086757660), root),
  );
}

// Oklab (L, a, b) to linear sRGB. Outside 0..1 for a colour outside the sRGB gamut: clip or map it
// before display.
export fn linearSrgbFromOklab(lab: vec3f) -> vec3f {
  let root = vec3f(
    dot(vec3f(1.0, 0.3963377774, 0.2158037573), lab),
    dot(vec3f(1.0, -0.1055613458, -0.0638541728), lab),
    dot(vec3f(1.0, -0.0894841775, -1.2914855480), lab),
  );
  let lms = root * root * root;
  return vec3f(
    dot(vec3f(4.0767416621, -3.3077115913, 0.2309699292), lms),
    dot(vec3f(-1.2684380046, 2.6097574011, -0.3413193965), lms),
    dot(vec3f(-0.0041960863, -0.7034186147, 1.7076147010), lms),
  );
}

// Oklab (L, a, b) to Oklch (L, C, h), h in radians, (-pi, pi]; h = 0 for a grey.
export fn oklchFromOklab(lab: vec3f) -> vec3f {
  let chroma = length(lab.yz);
  let hue = select(atan2(lab.z, lab.y), 0.0, chroma == 0.0);
  return vec3f(lab.x, chroma, hue);
}

// Oklch (L, C, h), h in radians, to Oklab (L, a, b).
export fn oklabFromOklch(lch: vec3f) -> vec3f {
  return vec3f(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z));
}

// Two linear sRGB colours mixed in Oklab; returns linear sRGB. t = 0 gives `start`, 1 gives `end`;
// t is not clamped, so values outside 0..1 extrapolate.
export fn oklabMix(start: vec3f, end: vec3f, t: f32) -> vec3f {
  return linearSrgbFromOklab(mix(oklabFromLinearSrgb(start), oklabFromLinearSrgb(end), t));
}

// The sRGB transfer function (IEC 61966-2-1), per channel: display values (a texture read as unorm, a
// colour written as hex) to the linear sRGB the other functions take. Odd outside 0..1.
export fn oklabLinearFromSrgb(encoded: vec3f) -> vec3f {
  let m = abs(encoded);
  let curve = pow((m + 0.055) / 1.055, vec3f(2.4));
  return sign(encoded) * select(curve, m / 12.92, m <= vec3f(0.04045));
}

// The inverse: linear sRGB to display values, per channel. Odd outside 0..1; clamp first for display.
export fn oklabSrgbFromLinear(linear: vec3f) -> vec3f {
  let m = abs(linear);
  let curve = 1.055 * pow(m, vec3f(1.0 / 2.4)) - 0.055;
  return sign(linear) * select(curve, m * 12.92, m <= vec3f(0.0031308));
}
