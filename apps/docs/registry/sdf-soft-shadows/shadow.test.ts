import { it, expect } from 'vitest';
import { sdfSoftShadow, sdfAmbientOcclusion } from './sdf-soft-shadows';
import { sdfSphere, type SdfPoint } from '../sdf-operators/sdf-operators';
const options = { near: 0.002, far: 10, width: 0.04, minStep: 0.004, maxSteps: 512 };
const up: SdfPoint = [0, 1, 0];
it('resolves the disc penumbra on a plane at two caster heights', () => {
  for (const height of [2, 4]) {
    // Distant disc: tangent rays slope ±w, edges at sqrt(1+w²) ± height*w.
    const field = ([x, y, z]: SdfPoint) => sdfSphere([x, y - height, z], 1);
    const edge = (outer: boolean) => {
      let low = 0.7,
        high = 1.3;
      for (let i = 0; i < 24; i++) {
        const x = (low + high) / 2,
          v = sdfSoftShadow([x, 0, 0], up, options, field);
        if (outer ? v < 1 : v === 0) low = x;
        else high = x;
      }
      return high;
    };
    const width = edge(true) - edge(false),
      expected = 2 * height * options.width;
    console.log({ height, width, expected, error: Math.abs(width - expected) });
    expect(Math.abs(width - expected)).toBeLessThan(0.01);
  }
});
it('keeps the grazing silhouette continuous across sample transitions', () => {
  const d: SdfPoint = [Math.sqrt(0.99), 0.1, 0];
  let previous = 0,
    jump = 0,
    reversal = 0;
  for (let i = 0; i <= 800; i++) {
    const value = sdfSoftShadow(
      [0, 0, 0.8 + i / 2000],
      d,
      options,
      ([x, y, z]) => Math.hypot(x - 4 * d[0], y - 0.4, z) - 1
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
  expect(sdfAmbientOcclusion([0, 0, 0], up, 1, (p) => p[1])).toBe(1);
  expect(sdfAmbientOcclusion([0, 0, 0], up, 1, (p) => Math.min(p[1], 0.5 - p[1]))).toBe(0.25);
  expect(() => sdfSoftShadow([0, 0, 0], up, { ...options, width: 0 }, () => 0)).toThrow('width');
});
