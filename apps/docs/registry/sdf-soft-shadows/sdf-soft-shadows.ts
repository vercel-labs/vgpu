import type { SdfOperatorsPoint } from '../sdf-operators/sdf-operators';
export interface SdfSoftShadowsOptions {
  near: number;
  far: number;
  width: number;
  minStep: number;
  maxSteps: number;
}
type Field = (p: SdfOperatorsPoint) => number;
function valid(key: string, condition: boolean) {
  if (!condition) throw new RangeError(key);
}
function positive(key: string, x: number) {
  valid(key, Number.isFinite(x) && x > 0);
}
function along(p: SdfOperatorsPoint, n: SdfOperatorsPoint, t: number, field: Field) {
  const h = field([p[0] + t * n[0], p[1] + t * n[1], p[2] + t * n[2]]);
  valid('distance', Number.isFinite(h));
  return h;
}
const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function sdfSoftShadowsCpu(
  origin: SdfOperatorsPoint,
  direction: SdfOperatorsPoint,
  options: SdfSoftShadowsOptions,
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
    t = near;
  for (let i = 0; i < maxSteps && t <= far; i++) {
    const h = along(origin, direction, t, field);
    slope = Math.min(slope, h / t);
    if (slope <= -width) return 0;
    t += Math.max(minStep, Math.abs(h));
  }
  const u = clamp(0.5 + (0.5 * slope) / width);
  return u * u * (3 - 2 * u);
}
export function sdfSoftShadowsOcclusionSample(distance: number, height: number) {
  valid('distance', Number.isFinite(distance));
  positive('height', height);
  return clamp(distance / height);
}
export function sdfSoftShadowsAmbientOcclusionCpu(p: SdfOperatorsPoint, normal: SdfOperatorsPoint, radius: number, field: Field) {
  valid('p', p.every(Number.isFinite));
  valid('normal', Math.abs(Math.hypot(...normal) - 1) < 1e-6);
  positive('radius', radius);
  return [0.25, 0.5, 0.75, 1].reduce(
    (sum, f) => sum + sdfSoftShadowsOcclusionSample(along(p, normal, f * radius, field), f * radius) / 4,
    0
  );
}
