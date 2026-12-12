/**
 * The state builder and the CPU twins against the contract: the worked values computed by hand from
 * the first and last rows of the authors' tables, the layout of the tables, the interpolation
 * (Bezier ends, continuity across integer turbidities, linearity in albedo), the shape of the sky,
 * the notice that must travel with the tables, and the validation. No GPU.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  HOSEK_WILKIE_SKY_DEFAULTS,
  hosekWilkieSkyChiCpu,
  hosekWilkieSkyDistributionCpu,
  hosekWilkieSkyRadianceAnglesCpu,
  hosekWilkieSkyRadianceCpu,
  hosekWilkieSkyState,
  type Vec3,
} from './hosek-wilkie-sky';
import { HOSEK_WILKIE_SKY_COEFFICIENTS, HOSEK_WILKIE_SKY_RADIANCES } from './hosek-wilkie-sky-data';

const deg = (d: number) => (d * Math.PI) / 180;
const sunAt = (elevation: number, azimuth = 0): Vec3 => [Math.cos(deg(elevation)) * Math.cos(deg(azimuth)), Math.sin(deg(elevation)), Math.cos(deg(elevation)) * Math.sin(deg(azimuth))];

function expectClose(actual: readonly number[], expected: readonly number[], relative: number, absolute = 0): void {
  expected.forEach((value, i) => {
    expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(relative * Math.abs(value) + absolute);
  });
}

describe('the tables', () => {
  it('hold 2 albedos x 10 turbidities x 6 control points (x 9 parameters) per channel', () => {
    expect(HOSEK_WILKIE_SKY_COEFFICIENTS.map((t) => t.length)).toEqual([1080, 1080, 1080]);
    expect(HOSEK_WILKIE_SKY_RADIANCES.map((t) => t.length)).toEqual([120, 120, 120]);
    // First and last entries as printed in the authors' file.
    expect(HOSEK_WILKIE_SKY_COEFFICIENTS[0]![0]).toBe(-1.099459);
    expect(HOSEK_WILKIE_SKY_COEFFICIENTS[2]![1079]).toBe(0.6966285);
    expect(HOSEK_WILKIE_SKY_RADIANCES[0]![0]).toBe(1.962684);
    expect(HOSEK_WILKIE_SKY_RADIANCES[2]![119]).toBe(28.93432);
  });

  it('carry the authors\' BSD notice in the installed file that contains them', () => {
    const data = readFileSync(fileURLToPath(new URL('./hosek-wilkie-sky-data.ts', import.meta.url)), 'utf8');
    expect(data).toContain('Copyright (c) 2012 - 2013, Lukas Hosek and Alexander Wilkie');
    expect(data).toContain('Redistributions of source code must retain the above copyright');
    expect(data).toContain('IN NO EVENT SHALL THE COPYRIGHT HOLDERS BE LIABLE');
  });
});

describe('worked values of the contract', () => {
  it('sun on the horizon, turbidity 1, albedo 0: the state is the first control point; red at the zenith is 0.418436', () => {
    const state = hosekWilkieSkyState({ sunDirection: [1, 0, 0], turbidity: 1, albedo: 0 });
    // Table row 0 (A B C D E F G I H) of the red channel, and its first radiance.
    expectClose([state.a[0], state.b[0], state.c[0], state.d[0], state.e[0], state.f[0], state.g[0], state.i[0], state.h[0]], [-1.099459, -0.1335146, -4.083223, 5.919603, -0.1104166, 1.600158, -1.326538e-6, 4.917807, 0.5127716], 1e-15);
    expect(state.radiance[0]).toBe(1.962684);
    // theta = 0, gamma = 90 deg: (1 + A e^(B / 1.01)) = 0.0366860; C + D e^(E pi/2) + F 0 + G chi + I = 5.811577;
    // F = 0.213197, times 1.962684 = 0.418436.
    const zenith = hosekWilkieSkyRadianceCpu(state, [0, 1, 0]);
    expectClose([zenith[0]], [0.4184359573], 1e-9);
  });

  it('sun at the zenith, turbidity 10, albedo 1: the state is the last control point of the last block', () => {
    const state = hosekWilkieSkyState({ sunDirection: [0, 1, 0], turbidity: 10, albedo: 1 });
    const last = (table: readonly number[], parameter: number) => table[1080 - 9 + parameter]!;
    expect(state.a[0]).toBeCloseTo(last(HOSEK_WILKIE_SKY_COEFFICIENTS[0]!, 0), 12);
    expect(state.h[2]).toBeCloseTo(last(HOSEK_WILKIE_SKY_COEFFICIENTS[2]!, 8), 12);
    expectClose(state.radiance, [25.74284, 26.43066, 28.93432], 1e-14);
  });

  it('chi(H, 90 deg) = 1 / (1 + H^2)^(3/2)', () => {
    expectClose(hosekWilkieSkyChiCpu([0.5, 0, 2], 0), [1 / 1.25 ** 1.5, 1, 1 / 5 ** 1.5], 1e-14);
  });
});

describe('interpolation', () => {
  it('at x = 1/2 (sun at 11.25 degrees) weighs the six control points (1, 5, 10, 10, 5, 1) / 32', () => {
    // (11.25 / 90)^(1/3) = 1/2. Turbidity 1, albedo 0: the first block of each table.
    const state = hosekWilkieSkyState({ sunDirection: sunAt(11.25), turbidity: 1, albedo: 0 });
    const weights = [1, 5, 10, 10, 5, 1].map((w) => w / 32);
    const red = HOSEK_WILKIE_SKY_COEFFICIENTS[0]!;
    const expectedA = weights.reduce((sum, w, k) => sum + w * red[k * 9]!, 0);
    const expectedI = weights.reduce((sum, w, k) => sum + w * red[k * 9 + 7]!, 0);
    const expectedRadiance = weights.reduce((sum, w, k) => sum + w * HOSEK_WILKIE_SKY_RADIANCES[0]![k]!, 0);
    expect(state.a[0]).toBeCloseTo(expectedA, 12);
    expect(state.i[0]).toBeCloseTo(expectedI, 12);
    expect(state.radiance[0]).toBeCloseTo(expectedRadiance, 12);
  });

  it('is continuous across integer turbidities and linear in albedo', () => {
    for (const t of [2, 5, 9]) {
      const below = hosekWilkieSkyState({ sunDirection: sunAt(25), turbidity: t - 1e-9 });
      const at = hosekWilkieSkyState({ sunDirection: sunAt(25), turbidity: t });
      expectClose(below.c, at.c, 1e-7, 1e-9);
      expectClose(below.radiance, at.radiance, 1e-7);
    }
    const s0 = hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: 0 });
    const s1 = hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: 1 });
    const half = hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: 0.5 });
    expectClose(half.d, [0, 1, 2].map((k) => 0.5 * (s0.d[k]! + s1.d[k]!)), 1e-12, 1e-12);
  });

  it('takes one albedo per channel', () => {
    const mixed = hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: [0, 0.5, 1] });
    expect(mixed.radiance[0]).toBe(hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: 0 }).radiance[0]);
    expect(mixed.radiance[2]).toBe(hosekWilkieSkyState({ sunDirection: sunAt(25), albedo: 1 }).radiance[2]);
  });

  it('lifts a sun below the horizon onto it, glow included; a sun straight down is rejected', () => {
    const below = hosekWilkieSkyState({ sunDirection: [3, -0.6, 4] });
    const on = hosekWilkieSkyState({ sunDirection: [0.6, 0, 0.8] });
    expect(below.c).toEqual(on.c);
    expectClose(below.sunDirection, [0.6, 0, 0.8], 1e-15, 1e-15);
    expect(() => hosekWilkieSkyState({ sunDirection: [0, -1, 0] })).toThrow(/sunDirection must not point straight down/);
  });
});

describe('the shape of the sky', () => {
  const state = hosekWilkieSkyState({ sunDirection: sunAt(30) });

  it('the fit itself dips below 0 near the horizon at a low sun; the radiance is clamped at 0', () => {
    const state = hosekWilkieSkyState({ sunDirection: sunAt(5), turbidity: 10, albedo: 0 });
    const direction = sunAt(0, 110);
    const theta = Math.PI / 2;
    const s = state.sunDirection;
    const gamma = Math.acos(direction[0] * s[0] + direction[1] * s[1] + direction[2] * s[2]);
    expect(hosekWilkieSkyDistributionCpu(state, Math.cos(theta), gamma)[0]).toBeLessThan(0);
    expect(hosekWilkieSkyRadianceCpu(state, direction)).toEqual([0, 0, 0]);
    expect(hosekWilkieSkyRadianceAnglesCpu(state, theta, gamma)[0]).toBe(0);
  });

  it('is not negative over the upper hemisphere for the whole fitted range', () => {
    for (const turbidity of [1, 2, 4, 7, 10]) {
      for (const albedo of [0, 0.5, 1]) {
        for (const elevation of [0, 3, 15, 45, 90]) {
          const s = hosekWilkieSkyState({ sunDirection: sunAt(elevation), turbidity, albedo });
          for (let theta = 0; theta <= 90; theta += 10) {
            for (let azimuth = 0; azimuth <= 180; azimuth += 30) {
              const r = hosekWilkieSkyRadianceCpu(s, sunAt(90 - theta, azimuth));
              r.forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
            }
          }
        }
      }
    }
  });

  it('is mirror-symmetric about the sun\'s vertical plane and brightest towards the sun', () => {
    expectClose(hosekWilkieSkyRadianceCpu(state, sunAt(20, 70)), hosekWilkieSkyRadianceCpu(state, sunAt(20, -70)), 1e-12);
    const toward = hosekWilkieSkyRadianceCpu(state, sunAt(25, 0));
    const away = hosekWilkieSkyRadianceCpu(state, sunAt(25, 180));
    expect(toward[1]).toBeGreaterThan(away[1] * 3);
  });

  it('is blue at the zenith at noon and warmer at the horizon at a low sun', () => {
    const zenith = hosekWilkieSkyRadianceCpu(state, [0, 1, 0]);
    expect(zenith[2]).toBeGreaterThan(zenith[0] * 2);
    const low = hosekWilkieSkyState({ sunDirection: sunAt(2) });
    const horizon = hosekWilkieSkyRadianceCpu(low, sunAt(1, 0));
    expect(horizon[0]).toBeGreaterThan(horizon[2]);
  });

  it('gives the same radiance from angles and from a direction', () => {
    const d = sunAt(40, 50);
    const theta = Math.acos(d[1]);
    const s = state.sunDirection;
    const gamma = Math.acos(d[0] * s[0] + d[1] * s[1] + d[2] * s[2]);
    expectClose(hosekWilkieSkyRadianceAnglesCpu(state, theta, gamma), hosekWilkieSkyRadianceCpu(state, d), 1e-12);
  });
});

describe('validation names the field and returns nothing', () => {
  it('rejects values outside the fitted range', () => {
    expect(() => hosekWilkieSkyState({ sunDirection: sunAt(10), turbidity: 0.5 })).toThrow(/turbidity must be between 1 and 10/);
    expect(() => hosekWilkieSkyState({ sunDirection: sunAt(10), turbidity: 11 })).toThrow(/turbidity must be between 1 and 10/);
    expect(() => hosekWilkieSkyState({ sunDirection: sunAt(10), albedo: 1.5 })).toThrow(/albedo must be between 0 and 1/);
    expect(() => hosekWilkieSkyState({ sunDirection: sunAt(10), albedo: [0, -1, 0] })).toThrow(/albedo\[1\] must be between 0 and 1/);
    expect(() => hosekWilkieSkyState({ sunDirection: [0, 0, 0] })).toThrow(/sunDirection must not be zero/);
    expect(() => hosekWilkieSkyState({ sunDirection: [0, Number.NaN, 1] })).toThrow(/sunDirection\[1\] must be a finite number/);
  });

  it('defaults to turbidity 3 and albedo 0.1, and leaves its argument alone', () => {
    const options = Object.freeze({ sunDirection: Object.freeze([0, 2, 0]) as unknown as [number, number, number] });
    const state = hosekWilkieSkyState(options);
    expect(state.sunDirection).toEqual([0, 1, 0]);
    expect(options.sunDirection).toEqual([0, 2, 0]);
    expect(state).toEqual(hosekWilkieSkyState({ sunDirection: [0, 1, 0], ...HOSEK_WILKIE_SKY_DEFAULTS }));
  });
});
