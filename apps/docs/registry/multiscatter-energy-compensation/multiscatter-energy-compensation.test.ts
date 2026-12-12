/**
 * Tests of the CPU twins (`multiscatter-energy-compensation.ts`): the contract's worked values, and the
 * identities of the course notes checked by integration rather than by the formulas (the lobe returns
 * exactly the lost energy: a white surface in a white furnace reflects 1; F_avg is the cosine-weighted
 * mean of Schlick's Fresnel). The albedos come from split-sum-ibl's independent D-sampled integral. No GPU.
 */
import { describe, expect, it } from 'vitest';

import { splitSumDfgQuadratureCpu } from '../split-sum-ibl/split-sum-ibl';
import {
  multiscatterAverageAlbedoAtCpu,
  multiscatterAverageAlbedoCpu,
  multiscatterAverageAlbedoUniform,
  multiscatterAverageAlbedoTable,
  multiscatterCompensationCpu,
  multiscatterFresnelAverageCpu,
  multiscatterFresnelCpu,
  multiscatterLobeCpu,
  multiscatterSingleAlbedoCpu,
} from './multiscatter-energy-compensation';

describe('worked values of the contract', () => {
  it('white metal (f0 = 1), nv = 1, roughness 1: E = 1 - ln 2, F_ms = 1, compensation ln 2 = 0.6931472, total 1', () => {
    const e = 1 - Math.LN2;
    const dfg: [number, number] = [e, 0];
    const eAvg = 0.4091;
    expect(multiscatterFresnelCpu(multiscatterFresnelAverageCpu([1, 1, 1]), eAvg)).toEqual([1, 1, 1]);
    const c = multiscatterCompensationCpu(dfg, eAvg, [1, 1, 1]);
    expect(c[0]).toBeCloseTo(0.6931472, 7);
    expect(multiscatterSingleAlbedoCpu(dfg) + c[0]).toBeCloseTo(1, 12);
  });

  it('E_avg at roughness 1 is 0.4091 (both albedo estimators)', () => {
    expect(multiscatterAverageAlbedoCpu(1, 64, 4096)).toBeCloseTo(0.4091, 3);
    let sum = 0;
    for (let k = 0; k < 64; k++) {
      const mu = (k + 0.5) / 64;
      const [a, b] = splitSumDfgQuadratureCpu(mu, 1, 256);
      sum += (a + b) * mu;
    }
    expect((2 * sum) / 64).toBeCloseTo(0.4091, 3);
  });

  it('a dielectric (f0 = 0) gets almost nothing back: F_avg = 1/21, F_ms(E_avg 0.4091) = 0.00095452', () => {
    expect(multiscatterFresnelAverageCpu([0, 0, 0])[0]).toBeCloseTo(1 / 21, 12);
    expect(multiscatterFresnelCpu([1 / 21, 1 / 21, 1 / 21], 0.4091)[0]).toBeCloseTo(0.00095452, 8);
  });
});

describe('identities, by integration', () => {
  it('white furnace: E(mu_o) + integral of f_ms cos over the hemisphere = 1 (roughness 0.3, 0.6, 1; three views)', () => {
    for (const roughness of [0.3, 0.6, 1]) {
      const steps = 96;
      const albedo = Array.from({ length: steps }, (_, k) => {
        const [a, b] = splitSumDfgQuadratureCpu((k + 0.5) / steps, roughness, 192);
        return a + b;
      });
      const eAvg = (2 / steps) * albedo.reduce((s, e, k) => s + e * ((k + 0.5) / steps), 0);
      for (const k of [10, 50, 90]) {
        const eOut = albedo[k]!;
        // integral over the hemisphere of f_ms mu_i dw_i = 2 pi integral_0^1 f_ms mu_i dmu_i.
        let integral = 0;
        for (let j = 0; j < steps; j++) integral += multiscatterLobeCpu(eOut, albedo[j]!, eAvg) * ((j + 0.5) / steps) * ((2 * Math.PI) / steps);
        expect(eOut + integral, `roughness ${roughness}, view ${k}`).toBeCloseTo(1, 10);
      }
    }
  });

  it('white furnace for image-based light: with f0 = 1, A + B + compensation = 1, with (A, B) from the independent D-sampled integral', () => {
    for (const roughness of [0.2, 0.5, 0.8, 1]) {
      const eAvg = multiscatterAverageAlbedoCpu(roughness, 32, 512);
      for (const nv of [0.1, 0.5, 0.9]) {
        const dfg = splitSumDfgQuadratureCpu(nv, roughness, 256);
        const total = dfg[0] + dfg[1] + multiscatterCompensationCpu(dfg, eAvg, [1, 1, 1])[0];
        expect(total, `roughness ${roughness}, nv ${nv}`).toBeCloseTo(1, 10);
      }
    }
  });

  it('the E_avg lookup interpolates between the entries at (i + 0.5) / 32 and holds the ends', () => {
    const table = Float32Array.from({ length: 32 }, (_, i) => i);
    expect(multiscatterAverageAlbedoAtCpu(table, 0.5 / 32)).toBe(0);
    expect(multiscatterAverageAlbedoAtCpu(table, 1 / 32)).toBeCloseTo(0.5, 12);
    expect(multiscatterAverageAlbedoAtCpu(table, 0)).toBe(0);
    expect(multiscatterAverageAlbedoAtCpu(table, 1)).toBe(31);
    expect(multiscatterAverageAlbedoUniform(table).values[2]).toEqual([8, 9, 10, 11]);
    expect(() => multiscatterAverageAlbedoUniform(new Float32Array(31))).toThrow(/table must hold 32 finite numbers/);
  });

  it('F_avg is 2 integral F(mu) mu dmu of Schlick, by the midpoint rule', () => {
    for (const f0 of [0, 0.04, 0.5, 0.95]) {
      let sum = 0;
      const n = 20000;
      for (let k = 0; k < n; k++) {
        const mu = (k + 0.5) / n;
        sum += (f0 + (1 - f0) * (1 - mu) ** 5) * mu;
      }
      expect(multiscatterFresnelAverageCpu([f0, f0, f0])[0]).toBeCloseTo((2 * sum) / n, 7);
    }
  });

  it('F_ms is the sum of the bounces, F_avg^2 E_avg times (F_avg (1 - E_avg))^k over k', () => {
    const f = 0.8;
    const e = 0.6;
    let series = 0;
    for (let k = 0; k < 200; k++) series += f * f * e * (f * (1 - e)) ** k;
    expect(multiscatterFresnelCpu([f, f, f], e)[0]).toBeCloseTo(series, 12);
  });

  it('the E_avg table rises towards 1 as roughness falls', () => {
    const table = multiscatterAverageAlbedoTable(4, 16, 128);
    for (let i = 1; i < 4; i++) expect(table[i]!).toBeLessThan(table[i - 1]!);
    expect(table[0]!).toBeGreaterThan(0.95);
  });
});

describe('validation', () => {
  it('throws a RangeError naming the argument', () => {
    expect(() => multiscatterLobeCpu(0.5, 1.5, 0.5)).toThrow(/multiscatterLobeCpu: eIn must be a number from 0 to 1/);
    expect(() => multiscatterFresnelAverageCpu([0, Number.NaN, 0])).toThrow(/f0 must be three finite numbers/);
    expect(() => multiscatterAverageAlbedoCpu(0.5, 0)).toThrow(/steps must be an integer/);
    expect(() => multiscatterAverageAlbedoTable(0)).toThrow(/size must be an integer/);
    expect(multiscatterLobeCpu(0.5, 0.5, 1)).toBe(0);
  });
});
