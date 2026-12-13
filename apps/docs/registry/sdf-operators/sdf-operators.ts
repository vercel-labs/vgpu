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

/** Double-precision reference. All lengths share the caller's unit. */
export type SdfOperatorsPoint = readonly [number, number, number];
type V = SdfOperatorsPoint;
function check(fields: Record<string, number | readonly number[]>) {
  for (const [key, value] of Object.entries(fields)) {
    if (!(typeof value === 'number' ? Number.isFinite(value) : value.every(Number.isFinite)))
      throw new RangeError(key);
  }
}
function positive(key: string, value: number, zero = true) {
  if (!Number.isFinite(value) || value < 0 || (!zero && value === 0)) throw new RangeError(key);
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (p: V): V => {
  const l = Math.hypot(...p) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
};
export function sdfOperatorsSphere(p: V, r: number) {
  check({ p });
  positive('r', r);
  return Math.hypot(...p) - r;
}
function box(p: V, h: V, r: number) {
  check({ p, halfSize: h });
  positive('halfSize', Math.min(...h), false);
  positive('r', r);
  if (r > Math.min(...h)) throw new RangeError('r');
  const gaps = h.map((v, i) => v - r - Math.abs(p[i]!));
  return (Math.min(...gaps) >= 0 ? -Math.min(...gaps) : Math.hypot(...gaps.filter((x) => x < 0))) - r;
}
export const sdfOperatorsBox = (p: V, halfSize: V) => box(p, halfSize, 0);
export const sdfOperatorsRoundedBox = (p: V, halfSize: V, r: number) => box(p, halfSize, r);
export function sdfOperatorsCapsule(p: V, a: V, b: V, r: number) {
  check({ p, a, b });
  positive('r', r);
  const axis = sub(b, a),
    x = sub(p, a);
  const u = Math.min(Math.hypot(...axis), Math.max(0, dot(x, unit(axis))));
  return Math.hypot(...unit(axis).map((v, i) => x[i]! - u * v)) - r;
}
export function sdfOperatorsTorus(p: V, major: number, minor: number) {
  check({ p });
  positive('major', major);
  positive('minor', minor);
  if (minor > major) throw new RangeError('minor');
  const angle = Math.atan2(p[2], p[0]);
  return Math.hypot(p[0] - major * Math.cos(angle), p[1], p[2] - major * Math.sin(angle)) - minor;
}
export function sdfOperatorsCone(p: V, r: number, height: number) {
  check({ p });
  positive('r', r, false);
  positive('height', height, false);
  const x = Math.hypot(p[0], p[2]),
    y = p[1];
  const edge = sdfOperatorsCapsule([x, y, 0], [r, 0, 0], [0, height, 0], 0);
  const disk = Math.hypot(Math.max(0, x - r), y);
  return (y >= 0 && x / r + y / height <= 1 ? -1 : 1) * Math.min(edge, disk);
}
export function sdfOperatorsPlane(p: V, n: V, offset: number) {
  check({ p, n, offset });
  if (Math.abs(Math.hypot(...n) - 1) > 1e-6) throw new RangeError('n');
  return dot(p, n) - offset;
}
export function sdfOperatorsUnion(a: number, b: number) {
  check({ a, b });
  return Math.min(a, b);
}
export function sdfOperatorsIntersection(a: number, b: number) {
  check({ a, b });
  return Math.max(a, b);
}
export function sdfOperatorsSubtract(a: number, b: number) {
  return sdfOperatorsIntersection(a, -b);
}
export function sdfOperatorsSmoothUnion(a: number, b: number, k: number) {
  check({ a, b });
  positive('k', k);
  if (Math.abs(a - b) >= k) return Math.min(a, b);
  return (a + b) / 2 - k / 4 - (a - b) ** 2 / (4 * k);
}
export const sdfOperatorsSmoothIntersection = (a: number, b: number, k: number) => -sdfOperatorsSmoothUnion(-a, -b, k);
export const sdfOperatorsSmoothSubtract = (a: number, b: number, k: number) => -sdfOperatorsSmoothUnion(-a, b, k);
/** Fold p minus the centre; the centred, axis-symmetric shape must fit inside the cell. */
export function sdfOperatorsRepeat(p: V, period: V): V {
  check({ p, period });
  positive('period', Math.min(...period), false);
  const fold = (i: number) => p[i]! - period[i]! * Math.round(p[i]! / period[i]!);
  return [fold(0), fold(1), fold(2)];
}
export function sdfOperatorsMirror(p: V): V {
  check({ p });
  return [Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])];
}
export function sdfOperatorsTwist(p: V, rate: number): V {
  check({ p, rate });
  const angle = Math.atan2(p[2], p[0]) + p[1] * rate,
    r = Math.hypot(p[0], p[2]);
  return [r * Math.cos(angle), p[1], r * Math.sin(angle)];
}
export function sdfOperatorsTwistBound(rate: number, radius: number) {
  check({ rate });
  positive('radius', radius);
  return 1 + Math.abs(rate) * radius;
}
export function sdfOperatorsNormal(plus: V, minus: V): V {
  check({ plus, minus });
  return unit(sub(plus, minus));
}
export function sdfOperatorsNormalTetra(samples: readonly [number, number, number, number]): V {
  check({ samples });
  const [a, b, c, d] = samples;
  return unit([a - c + (b - d), a - b + (c - d), a - b + (d - c)]);
}
