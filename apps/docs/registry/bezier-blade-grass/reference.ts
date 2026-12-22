/** Double precision reference, root-relative, from Jahrmann & Wimmer §§5–6. */
type V = readonly [number, number, number];
type Clip = readonly [number, number, number, number];
const scale = (v: V, k: number): V => [v[0] * k, v[1] * k, v[2] * k];
const sum = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: V, b: V) => a.reduce((s, x, i) => s + x * b[i]!, 0);
const unit = (v: V, fallback: V = [0, 1, 0]) => (Math.hypot(...v) > 1e-7 ? scale(v, 1 / Math.hypot(...v)) : fallback);
export function bezierBladeWind(tip: V, h: number, wind: V) {
  return scale(wind, ((1 - Math.abs(dot(unit(wind), unit(tip)))) * tip[1]) / h);
}
export function bezierBladeForces(tip: V, h: number, front: V, wind: V, stiffness = 4) {
  const recovery = scale(sum([0, h, 0], scale(tip, -1)), stiffness);
  const gravity = sum([0, -h, 0], scale(front, h / 4));
  return sum(sum(recovery, gravity), bezierBladeWind(tip, h, wind));
}
// Integrate dimensionless slope; construct the quadratic in polar coordinates.
export function bladeStep(tip: V, h: number, front: V, wind: V, stiffness: number, dt: number) {
  const drag = bezierBladeWind(tip, h, wind);
  const gravity = unit(tip);
  const slope = (i: 0 | 2) =>
    (tip[i] / tip[1] + dt * (front[i] / 4 + drag[i] / h + gravity[i])) / (1 + dt * stiffness);
  const x = slope(0), z = slope(2);
  const angle = Math.atan(Math.hypot(x, z));
  const m = Math.max(0.05, 1 - Math.sin(angle));
  const chord = 3 * h / (2 + m + Math.hypot(Math.sin(angle), Math.cos(angle) - m));
  return { middle: [0, chord * m, 0] as V, tip: scale([x, 1, z], chord * Math.cos(angle)) };
}
export function bezierBladeValidate(tip: V, h: number) {
  const [x, y, z] = tip;
  const q = Math.hypot(x, z) / h;
  const m = h * Math.max(1 - q, 0.05 * Math.max(q, 1));
  const end: V = [x, Math.max(0, y), z];
  const polygon = m + Math.hypot(x, end[1] - m, z);
  const ratio = (3 * h) / (2 * Math.hypot(...end) + polygon);
  return { middle: scale([0, m, 0], ratio), tip: scale(end, ratio) };
}
export function bezierBladePoint(m: V, end: V, t: number) {
  return sum(scale(m, 2 * t * (1 - t)), scale(end, t * t));
}
export function bezierBladeTangent(m: V, end: V, t: number) {
  return unit(sum(scale(m, 2 - 4 * t), scale(end, 2 * t)), unit(m));
}
export function bezierBladeShadingNormal([x, y, z]: V, [a, b, c]: V) {
  return unit([y * c - z * b, z * a - x * c, x * b - y * a]);
}
export const bezierBladeTaper = (t: number) => 1 - t * t;
export const bezierBladeRootOcclusion = (t: number) => 0.15 + 0.85 * t;
export const bezierBladeOrientationVisible = (view: V, width: V) => Math.abs(dot(view, width)) <= 0.9;
export const bezierBladeDistanceVisible = (d: number, range: number, stratum: number) => d < range * (1 - stratum);
export const bezierBladeFrustumVisible = (root: Clip, mid: Clip, tip: Clip, tolerance = 0) =>
  [root, mid, tip].some(
    ([x, y, z, w]) =>
      w > 0 && Math.abs(x) <= w + tolerance && Math.abs(y) <= w + tolerance && z >= 0 && z <= w + tolerance,
  );
