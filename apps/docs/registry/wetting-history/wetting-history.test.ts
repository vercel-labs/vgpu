import { expect, it } from 'vitest';
import { wettingHistoryCoverage, wettingHistoryStep } from './reference';

it('separates running film from a damp stain in signed height units', () => {
  const marks = wettingHistoryStep([2, 2], -1, [0.8, 0.08], 0.5);
  expect(marks[0]).toBeCloseTo(1.6, 12);
  expect(marks[1]).toBeCloseTo(1.96, 12);
  expect(wettingHistoryCoverage([1.6, 1.96], 1.6, 0.1)).toEqual([0.5, 1]);
  expect(() => wettingHistoryCoverage(marks, 0, 0)).toThrow(/width/);
  expect(() => wettingHistoryStep(marks, 0, [0.2, 0.4], 0)).toThrow(/stainRate/);
});
