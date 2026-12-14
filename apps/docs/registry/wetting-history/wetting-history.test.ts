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

it('rejects nonlocal heights and bounds ten seconds of recession at 60 and 144 Hz', () => {
  expect(() => wettingHistoryStep([32, 32], 32.01, [0.8, 0.08], 1)).toThrow(/height/);
  expect(() => wettingHistoryStep([-33, 0], 0, [0.8, 0.08], 1)).toThrow(/previous/);
  expect(() => wettingHistoryCoverage([-33, 0], 0, 1)).toThrow(/marks/);
  // Emulate f32 subtraction followed by a truncated half high and a rounded half residual.
  const f = Math.fround;
  const half = (x: number) => {
    const step = 2 ** Math.max(-24, Math.floor(Math.log2(Math.abs(x))) - 10);
    return Math.round(x / step) * step;
  };
  for (const hz of [60, 144]) for (const start of [32, -31]) {
    let mark = start;
    for (let i = 0; i < 10 * hz; i++) {
      const next = f(mark - f(f(0.08) * f(1 / hz)));
      const scale = 2 ** (Math.floor(Math.log2(Math.abs(next))) - 10);
      const high = Math.trunc(next / scale) * scale;
      mark = f(high + half(next - high));
    }
    expect(Math.abs(mark - (start - 0.8))).toBeLessThan(0.003);
  }
});
