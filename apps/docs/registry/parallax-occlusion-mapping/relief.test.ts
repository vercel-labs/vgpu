import { expect, it } from 'vitest';
import { parallaxTrace, parallaxVisibility } from './parallax-occlusion-mapping';

it('solves a tilted plane exactly between samples, counts valley reads and bounds grazing rays', () => {
  const view = [0.6, 0, 0.8] as const;
  for (const steps of [16, 32]) {
    const hit = parallaxTrace(view, 0.1, steps, steps, ([x]) => 0.6 + x);
    expect(hit.depth).toBeCloseTo(0.4 / 0.925, 12);
    expect(parallaxTrace(view, 0.1, steps, steps, () => 0).samples).toBe(steps + 1);
    expect(parallaxTrace(view, 0.1, steps, steps, () => 0.6).offset[0]).toBeCloseTo(-0.03, 12);
  }
  expect(parallaxTrace([1, 0, 0.001], 0.1, 4, 32, () => 0).offset[0]).toBe(-2);
  expect(parallaxVisibility(view, 0.6, 0.1, 2, () => 0.95)).toBeCloseTo(0.5);
  expect(parallaxVisibility([0, 0, -1], 0.6, 0.1, 2, () => 0)).toBe(0);
  expect(() => parallaxTrace(view, 1, 1, 1, () => NaN)).toThrow(/height/);
});
