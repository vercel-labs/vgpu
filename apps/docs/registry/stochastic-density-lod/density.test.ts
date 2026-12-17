import { expect, it } from 'vitest';
import { stochasticDensityKeepCpu } from './stochastic-density-lod';
import { compact, count } from './demo/field';

it('keeps both endpoints exact, including a collapsed or reversed range', () => {
  for (const id of [0, 1, 0xffff_ffff]) {
    for (const far of [2, 4, 12]) {
      expect(stochasticDensityKeepCpu(id, 4, 4, far)).toBe(1);
      expect(stochasticDensityKeepCpu(id, Math.max(5, far), 4, far)).toBe(0);
    }
  }
});

it('thins approximately half the coverage at midpoint, monotonically and gradually per id', () => {
  let total = 0;
  for (let id = 0; id < 4096; id++) {
    total += stochasticDensityKeepCpu(id, 8, 4, 12);
    let previous = 1;
    for (let i = 1; i <= 64; i++) {
      const value = stochasticDensityKeepCpu(id, 4 + i / 8, 4, 12);
      if (value > previous || previous - value > 0.188) throw new Error(`jump at ${id}, ${i}`);
      previous = value;
    }
  }
  expect(total / 4096).toBeCloseTo(0.5, 1);
});

it('submits only nonzero weights, preserving stable ids and restoring the full field', () => {
  const data = new Float32Array(count);
  const start = compact(data, 0, true);
  const ids = data.slice(0, start);
  const away = compact(data, 6, true);
  expect(away).toBeGreaterThan(0);
  expect(away).toBeLessThan(start);
  expect(start).toBeLessThan(count);
  const original = new Set(ids);
  expect(data.subarray(0, away).every((id) => original.has(id))).toBe(true);
  expect(compact(data, 6, false)).toBe(count);
  expect(new Set(data).size).toBe(count);
  expect(compact(data, 0, true)).toBe(start);
  expect(data.slice(0, start)).toEqual(ids);
});
