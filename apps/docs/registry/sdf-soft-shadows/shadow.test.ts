import { it, expect } from 'vitest';
import { sdfSoftShadowsCpu, sdfSoftShadowsAmbientOcclusionCpu } from './sdf-soft-shadows';
import { sdfOperatorsSphere, type SdfOperatorsPoint } from '../sdf-operators/sdf-operators';
const options = { near: 0.002, far: 10, width: 0.04, minStep: 0.004, maxSteps: 512 };
const up: SdfOperatorsPoint = [0, 1, 0];
it.each([
  { width: 0.04, minStep: 0.004, maxSteps: 512 },
  { width: 0.15, minStep: 0.02, maxSteps: 32 },
  { width: 0.08, minStep: 0.1, maxSteps: 24 },
])('resolves both tangent edges for disc slope $width and budget $maxSteps', (setup) => {
  for (const height of [2, 4]) {
    const field = ([x, y, z]: SdfOperatorsPoint) => sdfOperatorsSphere([x, y - height, z], 1);
    // Rays x ± w*y tangent to a unit circle centred at (0,H) give
    // |x ± H*w| / sqrt(1+w²) = 1. Search beyond both edges, even for w=.15.
    const edge = (outer: boolean) => {
      let low = 0;
      let high = 2;
      for (let i = 0; i < 26; i++) {
        const x = (low + high) / 2;
        const v = sdfSoftShadowsCpu([x, 0, 0], up, { ...options, ...setup }, field);
        if (outer ? v < 1 : v === 0) low = x;
        else high = x;
      }
      return high;
    };
    const inner = edge(false);
    const outer = edge(true);
    const centre = Math.hypot(1, setup.width);
    const halfWidth = height * setup.width;
    const error = Math.abs(outer - inner - 2 * halfWidth);
    console.log({ height, inner, outer, error });
    expect(error).toBeLessThan(0.01);
    expect(Math.abs(inner - (centre - halfWidth))).toBeLessThan(0.015);
    expect(Math.abs(outer - (centre + halfWidth))).toBeLessThan(0.015);
  }
});
it('uses signed angular clearance even for two consecutive positive samples', () => {
  // Plane parallel to ray, h=0.1 at t=0.5 and 0.6. With slope 1/3 the
  // minimum ratio is 1/2, so smoothstep(-1,1,1/2) = 27/32.
  const settings = { ...options, near: 0.5, width: 1 / 3, maxSteps: 2 };
  expect(sdfSoftShadowsCpu([0.1, 0, 0], up, settings, (p) => p[0])).toBeCloseTo(27 / 32, 12);
});
it.each([0.1, 0.35])('keeps the grazing silhouette continuous at %s radians', (angle) => {
  const d: SdfOperatorsPoint = [Math.cos(angle), Math.sin(angle), 0];
  let previous = 0,
    jump = 0,
    reversal = 0;
  for (let i = 0; i <= 800; i++) {
    const value = sdfSoftShadowsCpu(
      [0, 0, 0.8 + i / 2000],
      d,
      options,
      ([x, y, z]) => Math.hypot(x - 4 * d[0], y - 4 * d[1], z) - 1
    );
    jump = Math.max(jump, Math.abs(value - previous));
    reversal = Math.max(reversal, previous - value);
    previous = value;
  }
  console.log({ jump, reversal });
  expect(previous).toBe(1);
  expect(jump).toBeLessThan(0.01);
  expect(reversal).toBeLessThan(0.001);
});
it('returns open sky on a plane and detects a low ceiling', () => {
  expect(sdfSoftShadowsAmbientOcclusionCpu([0, 0, 0], up, 1, (p) => p[1])).toBe(1);
  expect(sdfSoftShadowsAmbientOcclusionCpu([0, 0, 0], up, 1, (p) => Math.min(p[1], 0.5 - p[1]))).toBe(0.25);
  expect(sdfSoftShadowsAmbientOcclusionCpu([0, 0, 0], up, 1, (p) => p[1] / 2)).toBe(0.5);
  expect(() => sdfSoftShadowsCpu([0, 0, 0], up, { ...options, width: 0 }, () => 0)).toThrow('width');
});
