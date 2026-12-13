// Technical snippets: Inigo Quilez, https://iquilezles.org/articles/
// 3D SDFs, Smooth minimum for SDFs and Numerical normals for SDFs.
// MIT License
//
// Copyright (c) Inigo Quilez
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

// Negative inside. The caller supplies nonnegative radii and positive dimensions.
export fn sdfOperatorsSphere(p: vec3f, r: f32) -> f32 { return length(p) - r; }

export fn sdfOperatorsBox(p: vec3f, halfSize: vec3f) -> f32 {
  let d = abs(p) - halfSize;
  return length(max(d, vec3f(0))) + min(0.0, max(d.x, max(d.y, d.z)));
}

// halfSize measures the outside, not the core.
export fn sdfOperatorsRoundedBox(p: vec3f, halfSize: vec3f, r: f32) -> f32 {
  return sdfOperatorsBox(p, halfSize - vec3f(r)) - r;
}

export fn sdfOperatorsCapsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let axis = b - a;
  let q = p - a;
  let span = dot(axis, axis);
  if (span == 0.0) { return length(q) - r; }
  return length(q - axis * saturate(dot(axis, q) / span)) - r;
}

export fn sdfOperatorsTorus(p: vec3f, major: f32, minor: f32) -> f32 {
  return length(vec2f(length(p.xz) - major, p.y)) - minor;
}

// Project the radial section onto both the sloping generator and the bottom disk.
export fn sdfOperatorsCone(p: vec3f, r: f32, height: f32) -> f32 {
  let q = vec2f(length(p.xz) - r, p.y);
  let side = vec2f(-r, height);
  let edge = q - side * saturate(dot(q, side) / dot(side, side));
  let base = vec2f(max(q.x, 0.0), q.y);
  let inside = q.y >= 0.0 && q.x * height + q.y * r <= 0.0;
  return select(1.0, -1.0, inside) * sqrt(min(dot(edge, edge), dot(base, base)));
}

export fn sdfOperatorsPlane(p: vec3f, n: vec3f, offset: f32) -> f32 { return dot(n, p) - offset; }
export fn sdfOperatorsUnion(a: f32, b: f32) -> f32 { return min(a, b); }
export fn sdfOperatorsIntersection(a: f32, b: f32) -> f32 { return max(a, b); }
export fn sdfOperatorsSubtract(a: f32, b: f32) -> f32 { return max(a, -b); }

// The two partial derivatives are nonnegative and sum to one throughout the blend.
export fn sdfOperatorsSmoothUnion(a: f32, b: f32, k: f32) -> f32 {
  if (k <= 0.0) { return min(a, b); }
  let gap = max(k - abs(a - b), 0.0);
  return min(a, b) - 0.25 * gap * (gap / k);
}
export fn sdfOperatorsSmoothIntersection(a: f32, b: f32, k: f32) -> f32 { return -sdfOperatorsSmoothUnion(-a, -b, k); }
export fn sdfOperatorsSmoothSubtract(a: f32, b: f32, k: f32) -> f32 { return -sdfOperatorsSmoothUnion(-a, b, k); }

// Fold relative to the centre BEFORE evaluating an axis-symmetric shape contained in the cell.
// An offset applied after this fold can select the wrong copy and invert the sign.
export fn sdfOperatorsRepeat(p: vec3f, period: vec3f) -> vec3f {
  let local = p - floor(p / period) * period;
  return select(local, local - period, local >= 0.5 * period);
}
export fn sdfOperatorsMirror(p: vec3f) -> vec3f { return abs(p); }
export fn sdfOperatorsTwist(p: vec3f, rate: f32) -> vec3f {
  let c = cos(rate * p.y);
  let s = sin(rate * p.y);
  return vec3f(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
// Rotation has norm one, the extra column has norm |rate| times radial distance.
export fn sdfOperatorsTwistBound(rate: f32, radius: f32) -> f32 { return 1.0 + abs(rate) * radius; }

export fn sdfOperatorsNormal(plus: vec3f, minus: vec3f) -> vec3f {
  let d = plus - minus;
  if (dot(d, d) == 0.0) { return vec3f(0); }
  return normalize(d);
}
// Samples at equal offsets in the directions +++, +--, -+-, --+.
export fn sdfOperatorsNormalTetra(samples: vec4f) -> vec3f {
  return sdfOperatorsNormal(vec3f(samples.x) + samples.yzw, samples.zwy + samples.wyz);
}
