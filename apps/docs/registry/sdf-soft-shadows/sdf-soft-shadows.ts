import type { SdfPoint } from '../sdf-operators/sdf-operators';
export interface SdfShadowOptions {
  near: number;
  far: number;
  width: number;
  minStep: number;
  maxSteps: number;
}
type Field = (p: SdfPoint) => number;
function valid(key: string, condition: boolean) {
  if (!condition) throw new RangeError(key);
}
function positive(key: string, x: number) {
  valid(key, Number.isFinite(x) && x > 0);
}
function along(p: SdfPoint, n: SdfPoint, t: number, field: Field) {
  const h = field([p[0] + t * n[0], p[1] + t * n[1], p[2] + t * n[2]]);
  valid('distance', Number.isFinite(h));
  return h;
}
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function sdfSoftShadow(
  origin: SdfPoint,
  direction: SdfPoint,
  options: SdfShadowOptions,
  field: Field
) {
  const { near, far, width, minStep, maxSteps } = options;
  valid('origin', origin.every(Number.isFinite));
  valid('direction', Math.abs(Math.hypot(...direction) - 1) < 1e-6);
  positive('near', near);
  valid('far', Number.isFinite(far) && far >= near);
  positive('width', width);
  positive('minStep', minStep);
  valid('maxSteps', Number.isInteger(maxSteps) && maxSteps >= 1 && maxSteps <= 65535);
  let slope = width,
    t = near,
    last = 0;
  for (let i = 0; i < maxSteps && t <= far; i++) {
    const h = along(origin, direction, t, field);
    slope = Math.min(slope, h / t);
    if (slope <= -width) return 0;
    // Intersection of consecutive empty balls projected onto their line of centres.
    if (last >= minStep && h > 0 && h <= Math.SQRT2 * last) {
      const back = (h * h) / (2 * last);
      const estimate = Math.sqrt(h * h - back * back) / (t - back);
      slope = Math.min(slope, Math.max(estimate, h / t - width * 0.015));
    }
    last = h;
    t += Math.max(minStep, Math.abs(h));
  }
  const u = clamp(0.5 + (0.5 * slope) / width);
  return u * u * (3 - 2 * u);
}
export function sdfOcclusionSample(distance: number, height: number) {
  valid('distance', Number.isFinite(distance));
  positive('height', height);
  return clamp(distance / height);
}
export function sdfAmbientOcclusion(p: SdfPoint, normal: SdfPoint, radius: number, field: Field) {
  valid('p', p.every(Number.isFinite));
  valid('normal', Math.abs(Math.hypot(...normal) - 1) < 1e-6);
  positive('radius', radius);
  return [0.25, 0.5, 0.75, 1].reduce(
    (sum, f) => sum + sdfOcclusionSample(along(p, normal, f * radius, field), f * radius) / 4,
    0
  );
}
