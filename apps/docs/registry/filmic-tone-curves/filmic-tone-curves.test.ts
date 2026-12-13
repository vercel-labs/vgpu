/**
 * The CPU twins and `filmicToneCurvesHableUniform` against the contract: the worked values computed by
 * hand, the properties the papers state, the inverses against a bisection of the forward curves
 * (independent of their closed forms), and the validation. No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  FILMIC_TONE_CURVES_HABLE_DEFAULTS,
  filmicToneCurvesHableCpu,
  filmicToneCurvesHableInverseCpu,
  filmicToneCurvesHablePartialCpu,
  filmicToneCurvesHableUniform,
  filmicToneCurvesLuminanceCpu,
  filmicToneCurvesPbrNeutralCpu,
  filmicToneCurvesPbrNeutralInverseCpu,
  filmicToneCurvesReinhardCpu,
  filmicToneCurvesReinhardExtendedCpu,
  filmicToneCurvesReinhardExtendedInverseCpu,
  filmicToneCurvesReinhardExtendedLuminanceCpu,
  type Vec3,
} from './filmic-tone-curves';

function expectClose(actual: readonly number[], expected: readonly number[], relative: number, absolute = 1e-12): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => {
    expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(relative * Math.abs(value) + absolute);
  });
}

/** The x in 0..hi with curve(x) = y, by bisection: the curves rise monotonically. */
function bisect(curve: (x: number) => number, y: number, hi: number): number {
  let lo = 0;
  let top = hi;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + top);
    if (curve(mid) < y) lo = mid;
    else top = mid;
  }
  return 0.5 * (lo + top);
}

const grey = (v: number): Vec3 => [v, v, v];

describe('worked values of the contract', () => {
  it('Reinhard maps 1 to 0.5', () => {
    expectClose(filmicToneCurvesReinhardCpu([1, 0, 3]), [0.5, 0, 0.75], 1e-15);
  });

  it('extended Reinhard, W = 4: 1 -> 0.53125, 4 -> 1, 0.5 -> 0.34375', () => {
    // 1 (1 + 1/16) / 2 = 0.53125; 4 (1 + 4/16) / 5 = 1; 0.5 (1 + 0.5/16) / 1.5 = 0.34375.
    expectClose(filmicToneCurvesReinhardExtendedCpu([1, 4, 0.5], 4), [0.53125, 1, 0.34375], 1e-15);
  });

  it('extended Reinhard on luminance, W = 4: (2, 1, 0.5) keeps its ratios', () => {
    // Y = 0.4252 + 0.7152 + 0.0361 = 1.1765; scale = (1 + 1.1765/16) / 2.1765 = 0.49323742...
    const out = filmicToneCurvesReinhardExtendedLuminanceCpu([2, 1, 0.5], 4);
    expectClose(out, [0.986474845, 0.493237422, 0.246618711], 1e-8);
  });

  it('Hable with the post constants: f(2) = 0.357430, f(11.2) = 0.725129, curve(1) = 0.492919', () => {
    // f(2) = (2 (0.3 + 0.05) + 0.004) / (2 (0.3 + 0.5) + 0.06) - 0.02 / 0.3 = 0.704 / 1.66 - 0.0666667.
    expectClose(filmicToneCurvesHablePartialCpu([2, 11.2, 0], FILMIC_TONE_CURVES_HABLE_DEFAULTS), [0.3574297189, 0.7251293784, 0], 1e-9);
    expectClose(filmicToneCurvesHableCpu([1, 5.6, 0]), [0.492918546, 1, 0], 1e-8);
  });

  it('PBR Neutral: grey 0.5 -> 0.46; (2, 1, 0.5) -> (0.96, 0.534091, 0.321136)', () => {
    // offset 0.04 -> (1.96, 0.96, 0.46); p = 1.96, pn = 1 - 0.0576 / 1.44 = 0.96, g = 1 / 1.15.
    expectClose(filmicToneCurvesPbrNeutralCpu(grey(0.5)), grey(0.46), 1e-14);
    expectClose(filmicToneCurvesPbrNeutralCpu([2, 1, 0.5]), [0.96, 0.5340905058, 0.3211357587], 1e-9);
  });
});

describe('properties the sources state', () => {
  const xs = Array.from({ length: 200 }, (_, i) => 10 ** (-4 + (i / 199) * 7));

  it('every curve maps 0 to 0 and rises monotonically', () => {
    const curves = [
      (x: number) => filmicToneCurvesReinhardCpu(grey(x))[0],
      (x: number) => filmicToneCurvesReinhardExtendedCpu(grey(x), 6)[0],
      (x: number) => filmicToneCurvesHableCpu(grey(x))[0],
      (x: number) => filmicToneCurvesPbrNeutralCpu(grey(x))[0],
    ];
    for (const curve of curves) {
      expect(Math.abs(curve(0))).toBeLessThan(1e-15);
      let previous = 0;
      for (const x of xs) {
        const y = curve(x);
        expect(y).toBeGreaterThan(previous);
        previous = y;
      }
    }
  });

  it('PBR Neutral subtracts 0.04 between 0.08 and 0.8, stays below 1, and keeps a grey grey', () => {
    expectClose(filmicToneCurvesPbrNeutralCpu([0.1, 0.4, 0.79]), [0.06, 0.36, 0.75], 1e-14);
    for (const x of xs) {
      const out = filmicToneCurvesPbrNeutralCpu([x, 0.3 * x, 0.05 * x]);
      expect(Math.max(...out)).toBeLessThan(1);
      const g = filmicToneCurvesPbrNeutralCpu(grey(x));
      expect(g[1]).toBe(g[0]);
    }
  });

  it('the offset of PBR Neutral is continuous at x = 0.08 and its compression at p = 0.76', () => {
    const below = filmicToneCurvesPbrNeutralCpu([0.08 - 1e-9, 0.5, 0.5]);
    const above = filmicToneCurvesPbrNeutralCpu([0.08 + 1e-9, 0.5, 0.5]);
    expectClose(below, above, 0, 1e-8);
    const under = filmicToneCurvesPbrNeutralCpu([0.8 - 1e-9, 0.5, 0.5]);
    const over = filmicToneCurvesPbrNeutralCpu([0.8 + 1e-9, 0.5, 0.5]);
    expectClose(under, over, 0, 1e-8);
  });

  it('negative channels count as 0', () => {
    expect(filmicToneCurvesReinhardCpu([-2, -1, -0.5])).toEqual([0, 0, 0]);
    expect(filmicToneCurvesHableCpu([-1, 1, -1])[0]).toBeCloseTo(0, 15);
    expect(filmicToneCurvesReinhardExtendedLuminanceCpu([-1, -1, -1], 4)).toEqual([0, 0, 0]);
  });

  it('luminance uses the Rec. 709 weights', () => {
    expect(filmicToneCurvesLuminanceCpu([1, 1, 1])).toBeCloseTo(1, 15);
    expect(filmicToneCurvesLuminanceCpu([0, 1, 0])).toBe(0.7152);
  });
});

describe('inverses against a bisection of the forward curve', () => {
  const ys = Array.from({ length: 101 }, (_, i) => i / 100);

  it('extended Reinhard, W = 1.5, 4 and 11', () => {
    for (const white of [1.5, 4, 11]) {
      for (const y of ys) {
        const expected = bisect((x) => filmicToneCurvesReinhardExtendedCpu(grey(x), white)[0], y, white * 2);
        expectClose(filmicToneCurvesReinhardExtendedInverseCpu(grey(y), white), grey(expected), 1e-9, 1e-12);
      }
    }
  });

  it('Hable, the post constants and a stiffer curve', () => {
    const curves = [FILMIC_TONE_CURVES_HABLE_DEFAULTS, { ...FILMIC_TONE_CURVES_HABLE_DEFAULTS, shoulderStrength: 0.22, linearAngle: 0.3, exposureBias: 1, whitePoint: 6 }];
    for (const curve of curves) {
      for (const y of ys) {
        const expected = bisect((x) => filmicToneCurvesHableCpu(grey(x), curve)[0], y, curve.whitePoint);
        expectClose(filmicToneCurvesHableInverseCpu(grey(y), curve), grey(expected), 1e-9, 1e-12);
      }
    }
  });

  it('PBR Neutral, round trips of colours over 12 stops', () => {
    const colours: Vec3[] = [];
    for (let i = 0; i < 60; i++) {
      const v = 2 ** (-8 + (12 * i) / 59);
      colours.push(grey(v), [v, 0.5 * v, 0.1 * v], [0.02 * v, v, 0.7 * v], [0.03, 0.06, v]);
    }
    for (const colour of colours) {
      const mapped = filmicToneCurvesPbrNeutralCpu(colour);
      if (Math.max(...mapped) >= 0.9999) continue;
      expectClose(filmicToneCurvesPbrNeutralInverseCpu(mapped), colour, 1e-8, 1e-12);
    }
  });

  it('inverses clamp display values to 0..1', () => {
    expect(filmicToneCurvesReinhardExtendedInverseCpu([-1, 2, 1], 4)).toEqual([0, 4, 4]);
    expectClose(filmicToneCurvesHableInverseCpu([-1, 2, 1]), [0, 5.6, 5.6], 1e-12);
  });
});

describe('validation names the field and returns nothing', () => {
  it('rejects a white at or below 0, and non-finite colours', () => {
    expect(() => filmicToneCurvesReinhardExtendedCpu([1, 1, 1], 0)).toThrow(/white must be above 0/);
    expect(() => filmicToneCurvesReinhardExtendedCpu([1, Number.NaN, 1], 4)).toThrow(/color\[1\] must be a finite number/);
    expect(() => filmicToneCurvesPbrNeutralCpu([1, 1] as unknown as Vec3)).toThrow(/color must be three numbers/);
  });

  it('rejects Hable curves the shader cannot evaluate', () => {
    expect(() => filmicToneCurvesHableUniform({ whitePoint: 0 })).toThrow(/whitePoint must be above 0/);
    expect(() => filmicToneCurvesHableUniform({ toeNumerator: 0.4 })).toThrow(/toeNumerator must be below toeDenominator/);
    expect(() => filmicToneCurvesHableUniform({ linearAngle: 1.2 })).toThrow(/linearAngle must be below 1/);
    expect(() => filmicToneCurvesHableUniform({ linearAngle: 0.05 })).toThrow(/linearAngle \* toeDenominator/);
    expect(() => filmicToneCurvesHableUniform({ exposureBias: Number.POSITIVE_INFINITY })).toThrow(/exposureBias must be a finite number/);
  });

  it('leaves its argument alone and returns the defaults when given nothing', () => {
    const options = Object.freeze({ whitePoint: 8 });
    expect(filmicToneCurvesHableUniform(options)).toEqual({ ...FILMIC_TONE_CURVES_HABLE_DEFAULTS, whitePoint: 8 });
    expect(filmicToneCurvesHableUniform()).toEqual({ ...FILMIC_TONE_CURVES_HABLE_DEFAULTS });
  });
});
