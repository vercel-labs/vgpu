/**
 * Tests of the CPU twins (`charlie-sheen.ts`): the contract's worked values, and identities that do not
 * depend on how the twins are written (D is normalised, Lambda vanishes head on and matches a second
 * integration in theta, the sheen is reciprocal, the albedo stays below 1, the half conversion is exact
 * on representable numbers). No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  charlieSheenAlbedoCpu,
  charlieSheenBaseScaleCpu,
  charlieSheenCpu,
  charlieSheenDistributionCpu,
  charlieSheenLambdaCpu,
  charlieSheenTableCpu,
  charlieSheenToHalf,
  charlieSheenVisibilityCpu,
  createCharlieSheenTable,
  type Vec3,
} from './charlie-sheen';

describe('worked values of the contract', () => {
  it('D at grazing half vectors: (2 + 1/alpha) / (2 pi) = 0.6366198 for alpha 0.5, 0.4774648 for alpha 1; 0 at nh = 1', () => {
    expect(charlieSheenDistributionCpu(0, 0.5)).toBeCloseTo(4 / (2 * Math.PI), 12);
    expect(charlieSheenDistributionCpu(0, 1)).toBeCloseTo(0.4774648, 7);
    expect(charlieSheenDistributionCpu(1, 0.5)).toBe(0);
  });

  it('Vis with Lambda 0 at nv = nl = 1 is 1/4; with Lambda 1 and 2 at nv = nl = 0.5 it is 1/4', () => {
    expect(charlieSheenVisibilityCpu(1, 1, 0, 0)).toBe(0.25);
    expect(charlieSheenVisibilityCpu(0.5, 0.5, 1, 2)).toBe(0.25);
    expect(charlieSheenBaseScaleCpu(0.5, [0.2, 0.8, 0.4])).toBeCloseTo(0.6, 12);
  });

  it('Lambda head on is 0 (D is normalised over projected area)', () => {
    for (const alpha of [0.2, 0.5, 1]) expect(Math.abs(charlieSheenLambdaCpu(1, alpha, 256))).toBeLessThan(1e-4);
  });
});

describe('identities', () => {
  it('D is normalised: integral D cos(theta) dw = 1', () => {
    for (const alpha of [0.1, 0.3, 0.7, 1]) {
      let sum = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) / n;
        sum += charlieSheenDistributionCpu(c, alpha) * c * ((2 * Math.PI) / n);
      }
      expect(sum).toBeCloseTo(1, 4);
    }
  });

  it('Lambda matches an integration over theta instead of cos(theta), within 0.5%', () => {
    for (const alpha of [0.25, 0.6, 1]) {
      for (const mu of [0.15, 0.5, 0.85]) {
        const s = Math.sqrt(1 - mu * mu);
        let sum = 0;
        const n = 400;
        for (let i = 0; i < n; i++) {
          const theta = ((i + 0.5) / n) * (Math.PI / 2);
          const d = charlieSheenDistributionCpu(Math.cos(theta), alpha);
          for (let j = 0; j < n; j++) {
            const phi = ((j + 0.5) / n) * 2 * Math.PI;
            const projected = s * Math.sin(theta) * Math.cos(phi) + mu * Math.cos(theta);
            if (projected > 0) sum += projected * d * Math.sin(theta) * (Math.PI / 2 / n) * ((2 * Math.PI) / n);
          }
        }
        const lambda = sum / mu - 1;
        expect(Math.abs(charlieSheenLambdaCpu(mu, alpha, 128) - lambda), `alpha ${alpha}, mu ${mu}`).toBeLessThan(5e-3 * (1 + lambda));
      }
    }
  });

  it('the sheen is reciprocal in nv and nl, and its albedo stays in (0, 1)', () => {
    expect(charlieSheenCpu(0.3, 0.4, 0.9, 0.5, 2, 0.1)).toBeCloseTo(charlieSheenCpu(0.3, 0.9, 0.4, 0.5, 0.1, 2), 14);
    for (const alpha of [0.1, 0.5, 1]) {
      for (const mu of [0.05, 0.5, 1]) {
        const e = charlieSheenAlbedoCpu(mu, alpha, (c) => charlieSheenLambdaCpu(c, alpha, 48), 48);
        expect(e).toBeGreaterThan(0);
        expect(e).toBeLessThan(1);
      }
    }
  });

  it('the albedo channel matches a Monte Carlo integral of D Vis nl over the hemisphere within 5%', () => {
    // Independent of the table's own integration: uniform hemisphere sampling (not the cos-theta grid),
    // with Lambda from a fine curve of charlieSheenLambdaCpu (256 points, not the table's 16 texels).
    const size = 16;
    const table = charlieSheenTableCpu(size, 64);
    let state = 0x5eed;
    const next = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    for (const [i, j] of [
      [15, 15],
      [7, 7],
      [3, 12],
      [12, 3],
    ] as const) {
      const mu = (i + 0.5) / size;
      const alpha = (j + 0.5) / size;
      const fine = Array.from({ length: 256 }, (_, k) => charlieSheenLambdaCpu((k + 0.5) / 256, alpha, 48));
      const lambda = (c: number) => {
        const x = Math.min(Math.max(c * 256 - 0.5, 0), 255);
        const k = Math.floor(x);
        return fine[k]! + (fine[Math.min(k + 1, 255)]! - fine[k]!) * (x - k);
      };
      const v: Vec3 = [Math.sqrt(1 - mu * mu), 0, mu];
      let sum = 0;
      const n = 100000;
      for (let k = 0; k < n; k++) {
        const z = next();
        const phi = 2 * Math.PI * next();
        const r = Math.sqrt(1 - z * z);
        if (z < 1e-3) continue;
        const h: Vec3 = [v[0] + r * Math.cos(phi), r * Math.sin(phi), v[2] + z];
        sum += charlieSheenCpu(h[2] / Math.hypot(...h), mu, z, alpha, lambda(mu), lambda(z)) * z * 2 * Math.PI;
      }
      const monteCarlo = sum / n;
      const tabled = table[(j * size + i) * 4 + 1]!;
      expect(Math.abs(tabled - monteCarlo) / monteCarlo, `mu ${mu}, alpha ${alpha}: table ${tabled}, Monte Carlo ${monteCarlo}`).toBeLessThan(0.05);
    }
  });

  it('the table holds Lambda and the albedo at the texel centres', () => {
    const table = charlieSheenTableCpu(4, 24);
    expect(table[(2 * 4 + 1) * 4]).toBeCloseTo(Math.fround(charlieSheenLambdaCpu(0.375, 0.625, 24)), 6);
    expect(table[(2 * 4 + 1) * 4 + 3]).toBe(1);
  });

  it('the half conversion is exact on representable values and rounds to nearest', () => {
    expect(charlieSheenToHalf(1)).toBe(0x3c00);
    expect(charlieSheenToHalf(-2)).toBe(0xc000);
    expect(charlieSheenToHalf(65504)).toBe(0x7bff);
    expect(charlieSheenToHalf(1e6)).toBe(0x7c00);
    expect(charlieSheenToHalf(2 ** -24)).toBe(1);
    expect(charlieSheenToHalf(1 + 2 ** -11)).toBe(0x3c00);
    expect(charlieSheenToHalf(1 + 3 * 2 ** -11)).toBe(0x3c02);
  });
});

describe('validation', () => {
  it('throws a RangeError naming the argument, before creating anything', () => {
    expect(() => charlieSheenDistributionCpu(0.5, 0)).toThrow(/alpha must be above 0 and at most 1/);
    expect(() => charlieSheenLambdaCpu(0, 0.5)).toThrow(/charlieSheenLambdaCpu: mu must be above 0/);
    expect(() => charlieSheenVisibilityCpu(1, 1, Number.NaN, 0)).toThrow(/lambdaView must be a finite number/);
    expect(() => charlieSheenTableCpu(1)).toThrow(/size must be an integer from 2 to 256/);
    expect(() => createCharlieSheenTable({} as never, { steps: 2 })).toThrow(/steps must be an integer from 4 to 1024/);
  });
});
