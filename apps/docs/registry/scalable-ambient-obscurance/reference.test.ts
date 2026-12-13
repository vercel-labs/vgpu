import { expect, it } from 'vitest';
import {
  scalableAmbientCpu,
  scalableAmbientPositionCpu,
  scalableAmbientContributionCpu,
  scalableAmbientUniform,
} from './reference';
it('reconstructs the centre and leaves planes and sky open', () => {
  expect(scalableAmbientPositionCpu([1, 1], [3, 3], 2, 3)).toEqual([0, 0, -2]);
  expect(scalableAmbientContributionCpu([0, 0, 0.25], [0, 0, 1], 2, 0.5, 0)).toBeCloseTo(3.99361, 5);
  for (const d of [0, 2]) expect([...scalableAmbientCpu(Array(9).fill(d), [3, 3])]).toEqual(Array(9).fill(1));
  for (const [key, v] of Object.entries({ strength: -1, bias: NaN, radius: 0, edge: Infinity, fovY: Math.PI }))
    expect(() => scalableAmbientUniform([3, 3], { [key]: v })).toThrow(key);
});

it('accepts a pixel focal length and requires a single projection convention', () => {
  expect(scalableAmbientUniform([64, 32], { focal: 80 }).focal).toBe(80);
  expect(() => scalableAmbientUniform([64, 32], { focal: 80, fovY: 1 })).toThrow('focal');
  expect(() => scalableAmbientUniform([64, 32], { contrast: 0 })).toThrow('contrast');
});
