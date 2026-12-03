/**
 * Tests of the CPU reference itself against the worked values of `contract.md` section 5, which
 * a reader can check by hand. No GPU: this is what the GPU tests are measured against.
 */
import { describe, expect, it } from 'vitest';

import {
  accumulateStep,
  coverageMap,
  coverageOf,
  crossedSineField,
  fadeOf,
  flatField,
  foamTexelPosition,
  jacobianAt,
  jacobianMap,
  mean,
  packOf,
  roundToHalf,
  sampleChannel,
  sineField,
  storedFoam,
  unpackOf,
  type FoamParameters,
} from './reference';

const WORKED = { width: 256, patchSize: 256, waves: 8, slope: 0.8 } as const;
const SCALE = [-14, 34, -14] as const;
const worked = sineField({ ...WORKED, scaleComponent: -14 });
const workedParameters: FoamParameters = { patchSize: 256, scale: SCALE, threshold: 0.5, softness: 0.325, lifetime: 4 };

describe('the worked values of contract section 5', () => {
  const k = (2 * Math.PI * 8) / 256;

  it('the field is r(i, j) = -(a / 14) sin(k (i + 0.5)) with a = 0.8 / k', () => {
    expect(0.8 / k).toBeCloseTo(4.0744, 4);
    expect(worked.data[15 * 4]).toBeCloseTo(-(0.8 / k / 14) * Math.sin(k * 15.5), 12);
    expect(worked.data[1]).toBe(0);
    expect(worked.data[2]).toBe(0);
  });

  it('central differences give J = 1 + 0.8 cos(k x) sin(k d) / (k d), with sin(k d) / (k d) = 0.993587', () => {
    expect(Math.sin(k) / k).toBeCloseTo(0.993587, 6);
    for (const i of [0, 3, 15, 16, 40, 100, 200, 255]) {
      const x = i + 0.5;
      const want = 1 + 0.8 * Math.cos(k * x) * (Math.sin(k) / k);
      expect(jacobianAt(worked, SCALE, 256, [x, 77.5])).toBeCloseTo(want, 9);
    }
  });

  it('texel 15: J = 0.208958, coverage 0.895514; texel 0: J = 1.791042, coverage 0', () => {
    const j15 = jacobianAt(worked, SCALE, 256, foamTexelPosition(15, 9, 256, 256));
    expect(j15).toBeCloseTo(0.208958, 6);
    expect(coverageOf(j15, 0.5, 0.325)).toBeCloseTo(0.895514, 6);
    const j0 = jacobianAt(worked, SCALE, 256, foamTexelPosition(0, 9, 256, 256));
    expect(j0).toBeCloseTo(1.791042, 6);
    expect(coverageOf(j0, 0.5, 0.325)).toBe(0);
  });

  it('with the sign of scale dropped the two swap', () => {
    const wrongSign = [14, 34, 14] as const;
    expect(jacobianAt(worked, wrongSign, 256, foamTexelPosition(15, 9, 256, 256))).toBeCloseTo(1.791042, 6);
    expect(jacobianAt(worked, wrongSign, 256, foamTexelPosition(0, 9, 256, 256))).toBeCloseTo(0.208958 + 0, 4);
  });

  it('coverage never reaches 1 on this field: it would need cos(k x) <= -1.0379', () => {
    expect(-1.03125 / 0.993587).toBeCloseTo(-1.0379, 4);
    const map = coverageMap(worked, workedParameters, 256);
    expect(Math.max(...map)).toBeLessThan(0.9);
    expect(Math.max(...map)).toBeGreaterThan(0.89);
  });

  it('fade: foam 1, no coverage, lifetime 4, sixty steps of 1/60 s give exp(-0.25) = 0.7788', () => {
    let foam = 1;
    for (let step = 0; step < 60; step++) foam = fadeOf(foam, 0, 1 / 60, 4);
    expect(foam).toBeCloseTo(Math.exp(-0.25), 12);
    expect(foam).toBeCloseTo(0.7788, 4);
    expect(fadeOf(1, 0, 4, 4)).toBeCloseTo(1 / Math.E, 12);
  });
});

describe('coverage and fade', () => {
  it('coverage is 0 at J >= threshold, 1 at J <= threshold - softness, linear between', () => {
    expect(coverageOf(0.5, 0.5, 0.325)).toBe(0);
    expect(coverageOf(3, 0.5, 0.325)).toBe(0);
    expect(coverageOf(0.175, 0.5, 0.325)).toBeCloseTo(1, 12);
    expect(coverageOf(-2, 0.5, 0.325)).toBe(1);
    expect(coverageOf(0.3375, 0.5, 0.325)).toBeCloseTo(0.5, 12);
  });

  it('max keeps old foam where coverage is lower, and dt 0 still applies max', () => {
    expect(fadeOf(0.8, 0.2, 0, 4)).toBe(0.8);
    expect(fadeOf(0.2, 0.8, 0, 4)).toBe(0.8);
    expect(fadeOf(0.8, 0.5, 4, 4)).toBeCloseTo(0.5, 12);
    expect(fadeOf(0.8, 0.1, 4, 4)).toBeCloseTo(0.8 / Math.E, 12);
  });

  it('accumulateStep: null previous means zeros, so the result is c', () => {
    const c = coverageMap(worked, workedParameters, 32);
    const first = accumulateStep(null, worked, workedParameters, 32, 0.5);
    expect([...first]).toEqual([...c]);
    const second = accumulateStep(first, flatField(256), workedParameters, 32, 4);
    for (let i = 0; i < c.length; i++) expect(second[i]).toBeCloseTo(c[i]! / Math.E, 12);
  });
});

describe('the two-part storage of the foam map', () => {
  it('r is a multiple of 1/1024, |g| <= 1/2048, r + g = f', () => {
    for (let n = 0; n <= 5000; n++) {
      const f = n / 5000;
      const [r, g] = packOf(f);
      expect(r * 1024).toBe(Math.round(r * 1024));
      expect(Math.abs(g)).toBeLessThanOrEqual(1 / 2048 + 1e-15);
      expect(unpackOf(r, g)).toBeCloseTo(f, 14);
    }
  });

  it('roundToHalf: nearest, ties to even, subnormals kept', () => {
    expect(roundToHalf(1 + 2 ** -11)).toBe(1); // tie, even is 1
    expect(roundToHalf(1 + 3 * 2 ** -11)).toBe(1 + 2 ** -9); // tie, even is up
    expect(roundToHalf(0.1)).toBe(0.0999755859375);
    expect(roundToHalf(2 ** -24)).toBe(2 ** -24);
    expect(roundToHalf(2 ** -26)).toBe(0);
    expect(roundToHalf(-0.3)).toBe(-roundToHalf(0.3));
  });

  it('a single half float loses the fade: 0.0830 after 600 steps at 60 / s, stalls at 0.586 for lifetime 10 at 240 / s', () => {
    // The two numbers of the contract, reproduced with a half-float store of the whole value.
    let a = 1;
    for (let step = 0; step < 600; step++) a = roundToHalf(a * Math.exp(-1 / 60 / 4));
    expect(a).toBeGreaterThan(0.0825);
    expect(a).toBeLessThan(0.0835);
    expect(Math.abs(a / Math.exp(-2.5) - 1)).toBeGreaterThan(0.005);
    let b = 1;
    for (let step = 0; step < 6000; step++) b = roundToHalf(b * Math.exp(-1 / 240 / 10));
    expect(b).toBeGreaterThan(0.5);
  });

  it('the two-part store keeps the fade within 0.5%: exp(-2.5) after 600 steps of 1/60 s (lifetime 4) and 6000 of 1/240 s (lifetime 10)', () => {
    const run = (steps: number, dt: number, lifetime: number): number => {
      let f = 1;
      for (let step = 0; step < steps; step++) f = storedFoam(fadeOf(f, 0, dt, lifetime));
      return f;
    };
    expect(Math.abs(run(600, 1 / 60, 4) / Math.exp(-2.5) - 1)).toBeLessThan(0.005);
    expect(Math.abs(run(6000, 1 / 240, 10) / Math.exp(-2.5) - 1)).toBeLessThan(0.005);
  });
});

describe('sampling', () => {
  it('at a texel centre the sample is the texel; halfway it is the mean; the field repeats', () => {
    const field = crossedSineField(16);
    const at = (i: number, j: number, c: number) => field.data[(j * 16 + i) * 4 + c]!;
    expect(sampleChannel(field, 3.5 / 16, 5.5 / 16, 0)).toBeCloseTo(at(3, 5, 0), 12);
    expect(sampleChannel(field, 4 / 16, 5.5 / 16, 2)).toBeCloseTo((at(3, 5, 2) + at(4, 5, 2)) / 2, 12);
    expect(sampleChannel(field, 0.2, 0.7, 0)).toBeCloseTo(sampleChannel(field, 1.2, -0.3, 0), 12);
    // Texel 0 and texel size - 1 are neighbours: halfway between them is the seam, u = 0.
    expect(sampleChannel(field, 0, 5.5 / 16, 0)).toBeCloseTo((at(15, 5, 0) + at(0, 5, 0)) / 2, 12);
  });

  it('a texture of another size: d = patchSize / width', () => {
    // 64-texel texture of the same sine (patch 200 m): J at the foam texel is 1 + 0.8 cos(k x) sin(k d) / (k d).
    const field = sineField({ width: 64, patchSize: 200, waves: 4, slope: 0.8, scaleComponent: -14 });
    const k = (2 * Math.PI * 4) / 200;
    const d = 200 / 64;
    const x = 33.3;
    // The texture is piecewise linear between texels, so only an approximation of the exact value holds.
    const want = 1 + 0.8 * Math.cos(k * x) * (Math.sin(k * d) / (k * d));
    expect(jacobianAt(field, [-14, 34, -14], 200, [x, 12.3])).toBeCloseTo(want, 1);
  });
});

describe('the fields of the tests', () => {
  const scale = [-14, 34, -9] as const;
  const parameters: FoamParameters = { patchSize: 256, scale, threshold: 0.5, softness: 0.325, lifetime: 4 };

  it('the crossed field has cross terms, and a spread of J: no coverage, partial and full', () => {
    const field = crossedSineField(256);
    const jacobian = jacobianMap(field, parameters, 256);
    const c = jacobian.map((v) => coverageOf(v, 0.5, 0.325));
    const share = (predicate: (v: number) => boolean) => [...c].filter(predicate).length / c.length;
    // Print the numbers a reader would want when changing the field.
    console.info(
      `crossed field: J in [${Math.min(...jacobian).toFixed(3)}, ${Math.max(...jacobian).toFixed(3)}], c = 0 on ${(100 * share((v) => v === 0)).toFixed(1)}%, c = 1 on ${(100 * share((v) => v === 1)).toFixed(1)}%, mean c ${mean(c).toFixed(3)}`,
    );
    expect(share((v) => v === 0)).toBeGreaterThan(0.3);
    expect(share((v) => v === 1)).toBeGreaterThan(0.01);
    expect(share((v) => v > 0.05 && v < 0.95)).toBeGreaterThan(0.1);

    // The cross terms matter: the Jacobian with them dropped differs a lot somewhere.
    let largest = 0;
    for (let j = 0; j < 256; j += 7) {
      for (let i = 0; i < 256; i += 7) {
        const p = foamTexelPosition(i, j, 256, 256);
        const at = (x: number, z: number): [number, number] => [
          scale[0] * sampleChannel(field, x / 256, z / 256, 0),
          scale[2] * sampleChannel(field, x / 256, z / 256, 2),
        ];
        const dDxdx = (at(p[0] + 1, p[1])[0] - at(p[0] - 1, p[1])[0]) / 2;
        const dDzdz = (at(p[0], p[1] + 1)[1] - at(p[0], p[1] - 1)[1]) / 2;
        const noCross = (1 + dDxdx) * (1 + dDzdz);
        largest = Math.max(largest, Math.abs(noCross - jacobianAt(field, scale, 256, p)));
      }
    }
    expect(largest).toBeGreaterThan(0.1);
  });

  it('swapping sx and sz changes the sine field (the synthetic scale is [-14, 34, -9] for that reason)', () => {
    const field = sineField({ ...WORKED, scaleComponent: -14 });
    const p = foamTexelPosition(15, 9, 256, 256);
    const right = jacobianAt(field, [-14, 34, -9], 256, p);
    const swapped = jacobianAt(field, [-9, 34, -14], 256, p);
    expect(Math.abs(right - swapped)).toBeGreaterThan(0.1);
  });
});
