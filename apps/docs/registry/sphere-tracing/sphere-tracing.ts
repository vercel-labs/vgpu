import { sdfOperatorsNormalTetra, type SdfOperatorsPoint } from '../sdf-operators/sdf-operators';
type Field = (p: SdfOperatorsPoint) => number;
export interface SphereTracingOptions {
  near: number;
  far: number;
  epsilon: number;
  cone: number;
  relaxation: number;
  maxSteps: number;
}
export interface SphereTracingHit {
  t: number;
  steps: number;
  hit: boolean;
}
function requireValue(name: string, valid: boolean) {
  if (!valid) throw new RangeError(name);
}
function sample(field: Field, p: SdfOperatorsPoint) {
  const d = field(p);
  requireValue('sceneDistance', Number.isFinite(d));
  return d;
}
export function sphereTracingCpu(
  origin: SdfOperatorsPoint,
  direction: SdfOperatorsPoint,
  options: SphereTracingOptions,
  field: Field
): SphereTracingHit {
  const { near, far, epsilon, cone, relaxation, maxSteps } = options;
  requireValue('origin', origin.every(Number.isFinite));
  requireValue('direction', Math.abs(Math.hypot(...direction) - 1) < 1e-6);
  for (const [key, value] of Object.entries(options)) requireValue(key, Number.isFinite(value));
  requireValue('near', near >= 0);
  requireValue('far', far >= near);
  requireValue('epsilon', epsilon > 0);
  requireValue('cone', cone >= 0);
  requireValue('relaxation', relaxation >= 1 && relaxation < 2);
  requireValue('maxSteps', Number.isInteger(maxSteps) && maxSteps > 0 && maxSteps <= 65535);
  let steps = 0,
    t = near,
    factor = relaxation;
  const evaluate = (range: number) => {
    steps++;
    return sample(field, [
      origin[0] + range * direction[0],
      origin[1] + range * direction[1],
      origin[2] + range * direction[2],
    ]);
  };
  let d = evaluate(t);
  while (true) {
    const radius = Math.abs(d),
      safe = t + radius;
    if (radius <= Math.max(epsilon, cone * t)) {
      if (steps < maxSteps && safe > t && safe <= far && Math.abs(evaluate(safe)) < radius) t = safe;
      return { t, steps, hit: true };
    }
    if (steps >= maxSteps || safe > far || safe === t) break;
    const candidate = Math.min(far, t + factor * radius);
    const next = evaluate(candidate);
    if (candidate > safe && (Math.sign(d) !== Math.sign(next) || candidate - safe >= Math.abs(next))) {
      if (steps >= maxSteps) break;
      factor = 1;
      t = safe;
      d = evaluate(safe);
    } else {
      t = candidate;
      d = next;
    }
  }
  return { t: far, steps, hit: false };
}
export function sphereTracingNormalCpu(p: SdfOperatorsPoint, epsilon: number, field: Field): SdfOperatorsPoint {
  requireValue('p', p.every(Number.isFinite));
  requireValue('epsilon', Number.isFinite(epsilon) && epsilon > 0);
  const at = (x: number, y: number, z: number) =>
    sample(field, [p[0] + epsilon * x, p[1] + epsilon * y, p[2] + epsilon * z]);
  return sdfOperatorsNormalTetra([at(1, 1, 1), at(1, -1, -1), at(-1, 1, -1), at(-1, -1, 1)]);
}
