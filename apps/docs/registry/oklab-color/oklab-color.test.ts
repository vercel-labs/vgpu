/**
 * Tests of the CPU twins (`oklab-color.ts`) against the contract: its worked values, the source's own
 * test vectors, round trips, and the validation. No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  linearSrgbFromOklabCpu,
  oklabCbrtCpu,
  oklabFromLinearSrgbCpu,
  oklabFromOklchCpu,
  oklabLinearFromSrgb,
  oklabMixCpu,
  oklabSrgbFromLinear,
  oklchFromOklabCpu,
  type Vec3,
} from './oklab-color';

function expectClose(actual: readonly number[], expected: readonly number[], absolute: number): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => {
    expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(absolute);
  });
}

/** XYZ (D65) to linear sRGB, IEC 61966-2-1 as tabulated by B. Lindbloom; only used to feed the source's XYZ vectors. */
function linearSrgbFromXyz([x, y, z]: Vec3): Vec3 {
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
}

describe('worked values of the contract', () => {
  it('mid grey 0.18 is L = cbrt(0.18) = 0.5646216, a = 0, b = 2.1e-8', () => {
    expectClose(oklabFromLinearSrgbCpu([0.18, 0.18, 0.18]), [0.5646216, 0, 2.1e-8], 1e-7);
  });

  it('white is (1, 0, 0) and black is (0, 0, 0)', () => {
    expectClose(oklabFromLinearSrgbCpu([1, 1, 1]), [1, 0, 0], 1e-7);
    expect(oklabFromLinearSrgbCpu([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('pure red is Lab (0.6279554, 0.2248631, 0.1258463), C = 0.2576833, h = 0.5102275 rad', () => {
    const lab = oklabFromLinearSrgbCpu([1, 0, 0]);
    expectClose(lab, [0.6279554, 0.2248631, 0.1258463], 1e-7);
    expectClose(oklchFromOklabCpu(lab), [0.6279554, 0.2576833, 0.5102275], 1e-7);
  });

  it('green and blue match the values published for CSS Color 4 (to 4 decimals)', () => {
    expectClose(oklabFromLinearSrgbCpu([0, 1, 0]), [0.8664, -0.2339, 0.1795], 6e-5);
    expectClose(oklabFromLinearSrgbCpu([0, 0, 1]), [0.452, -0.0325, -0.3115], 6e-5);
  });
});

describe("the source's XYZ test vectors, through linear sRGB", () => {
  const vectors: { xyz: Vec3; lab: Vec3 }[] = [
    { xyz: [0.95, 1, 1.089], lab: [1, 0, 0] },
    { xyz: [1, 0, 0], lab: [0.45, 1.236, -0.019] },
    { xyz: [0, 1, 0], lab: [0.922, -0.671, 0.263] },
    { xyz: [0, 0, 1], lab: [0.153, -1.415, -0.449] },
  ];
  for (const { xyz, lab } of vectors) {
    it(`XYZ ${xyz.join(', ')} gives Oklab ${lab.join(', ')} within 1e-3`, () => {
      expectClose(oklabFromLinearSrgbCpu(linearSrgbFromXyz(xyz)), lab, 1e-3);
    });
  }
});

describe('round trips and identities', () => {
  let seed = 12345;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 1.7 - 0.2;
  const colours = Array.from({ length: 200 }, (): Vec3 => [random(), random(), random()]);

  // The post prints the inverse matrices to 10 decimals: a round trip is exact to about 2e-7, not to doubles.
  it('linearSrgbFromOklab inverts oklabFromLinearSrgb within 5e-7, also out of gamut (-0.2..1.5)', () => {
    for (const c of colours) expectClose(linearSrgbFromOklabCpu(oklabFromLinearSrgbCpu(c)), c, 5e-7);
  });

  it('oklabFromOklch inverts oklchFromOklab', () => {
    for (const c of colours) {
      const lab = oklabFromLinearSrgbCpu(c);
      expectClose(oklabFromOklchCpu(oklchFromOklabCpu(lab)), lab, 1e-12);
    }
  });

  it('hue is in (-pi, pi], chroma is never negative, a grey has hue 0', () => {
    for (const c of colours) {
      const [, chroma, hue] = oklchFromOklabCpu(oklabFromLinearSrgbCpu(c));
      expect(chroma).toBeGreaterThanOrEqual(0);
      expect(hue).toBeGreaterThan(-Math.PI);
      expect(hue).toBeLessThanOrEqual(Math.PI);
    }
    expect(oklchFromOklabCpu([0.5, 0, 0])).toEqual([0.5, 0, 0]);
    expect(oklchFromOklabCpu([0.5, -0.1, 0])[2]).toBeCloseTo(Math.PI, 12);
  });

  it('oklabCbrt is odd and exact on cubes', () => {
    expectClose(oklabCbrtCpu([8, -27, 0]), [2, -3, 0], 1e-12);
  });

  it('oklabMix gives its ends at t = 0 and 1, and the Oklab midpoint at 0.5', () => {
    const blue: Vec3 = [0, 0, 1];
    const yellow: Vec3 = [1, 1, 0];
    expectClose(oklabMixCpu(blue, yellow, 0), blue, 5e-7);
    expectClose(oklabMixCpu(blue, yellow, 1), yellow, 5e-7);
    const middle = oklabFromLinearSrgbCpu(oklabMixCpu(blue, yellow, 0.5));
    const a = oklabFromLinearSrgbCpu(blue);
    const b = oklabFromLinearSrgbCpu(yellow);
    expectClose(middle, [0, 1, 2].map((i) => (a[i]! + b[i]!) / 2), 1e-7);
    // Lightness exactly halfway between blue (0.452) and yellow (0.968).
    expect(middle[0]).toBeCloseTo((a[0] + b[0]) / 2, 6);
  });

  it('oklabMix extrapolates outside 0..1', () => {
    const a = oklabFromLinearSrgbCpu([0.2, 0.2, 0.2]);
    const b = oklabFromLinearSrgbCpu([0.4, 0.4, 0.4]);
    expect(oklabFromLinearSrgbCpu(oklabMixCpu([0.2, 0.2, 0.2], [0.4, 0.4, 0.4], 2))[0]).toBeCloseTo(2 * b[0] - a[0], 6);
  });

  it('oklabSrgbFromLinear inverts oklabLinearFromSrgb, also below 0', () => {
    for (const x of [-0.7, -0.01, 0, 0.002, 0.04, 0.3, 1, 1.4]) {
      expect(oklabLinearFromSrgb(oklabSrgbFromLinear([x, x, x]))[0]).toBeCloseTo(x, 12);
    }
    expectClose(oklabSrgbFromLinear([0.21404114, 0, 1]), [0.5, 0, 1], 1e-8);
  });

  it('oklabLinearFromSrgb is the sRGB transfer function', () => {
    expectClose(oklabLinearFromSrgb([0, 1, 0.5]), [0, 1, 0.21404114], 1e-8);
    expectClose(oklabLinearFromSrgb([0.04045, 0.02, -0.5]), [0.04045 / 12.92, 0.02 / 12.92, -0.21404114], 1e-8);
  });
});

describe('validation', () => {
  it('names the argument and leaves the inputs alone', () => {
    const from: Vec3 = [0.1, 0.2, 0.3];
    const to: Vec3 = [0.3, 0.2, 0.1];
    expect(() => oklabMixCpu(from, to, Number.NaN)).toThrow('oklabMixCpu: t must be a finite number, got NaN.');
    expect(() => oklabMixCpu(from, [1, 2] as unknown as Vec3, 0.5)).toThrow('oklabMixCpu: end must be three finite numbers');
    expect(from).toEqual([0.1, 0.2, 0.3]);
    expect(to).toEqual([0.3, 0.2, 0.1]);
  });

  it('rejects non-finite components in every function', () => {
    const bad = [0, Number.POSITIVE_INFINITY, 0] as Vec3;
    expect(() => oklabFromLinearSrgbCpu(bad)).toThrow('oklabFromLinearSrgbCpu: rgb must be three finite numbers');
    expect(() => linearSrgbFromOklabCpu(bad)).toThrow('linearSrgbFromOklabCpu: lab');
    expect(() => oklchFromOklabCpu(bad)).toThrow('oklchFromOklabCpu: lab');
    expect(() => oklabFromOklchCpu(bad)).toThrow('oklabFromOklchCpu: lch');
    expect(() => oklabCbrtCpu(bad)).toThrow('oklabCbrtCpu: x');
    expect(() => oklabLinearFromSrgb(bad)).toThrow('oklabLinearFromSrgb: encoded');
  });
});
