/**
 * Tests of the CPU twins (`split-sum-ibl.ts`): the contract's worked values, and checks that do not
 * depend on how the twins are written (the visible-normal estimator agrees with an independent
 * D-sampled integral; A + B at nv = 1, roughness 1 has the closed form 1 - ln 2; the prefilter of a
 * constant environment is that constant). No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  createSplitSumIbl,
  splitSumDfgCpu,
  splitSumDfgQuadratureCpu,
  splitSumHammersleyCpu,
  splitSumLevelCpu,
  splitSumPrefilterCpu,
  splitSumSampleLevelCpu,
  splitSumSpecularCpu,
  splitSumTexelSolidAngleCpu,
  type Vec3,
} from './split-sum-ibl';

describe('worked values of the contract', () => {
  it('a mirror seen head on reflects everything: (A, B) at nv = 1, roughness 0 is (1, 0)', () => {
    const [a, b] = splitSumDfgCpu(1, 0, 16);
    expect(a).toBeCloseTo(1, 12);
    expect(b).toBeCloseTo(0, 12);
  });

  it('A + B at nv = 1, roughness 1 (alpha 1, D = 1 / pi) is 2 * integral_0^(pi/4) cos 2t tan t dt = 1 - ln 2 = 0.3068528', () => {
    const [a, b] = splitSumDfgQuadratureCpu(1, 1, 1024);
    expect(a + b).toBeCloseTo(1 - Math.LN2, 5);
    const [ma, mb] = splitSumDfgCpu(1, 1, 16384);
    expect(ma + mb).toBeCloseTo(1 - Math.LN2, 4);
  });

  it('nv = 0.5, roughness 0.5: (A, B) = (0.83491, 0.02235)', () => {
    const [a, b] = splitSumDfgQuadratureCpu(0.5, 0.5, 1024);
    expect(a).toBeCloseTo(0.83491, 4);
    expect(b).toBeCloseTo(0.02235, 4);
  });

  it('Hammersley: point 1 of 4 is (0.25, 0.5), point 3 of 4 is (0.75, 0.75), point 0 is (0, 0)', () => {
    expect(splitSumHammersleyCpu(1, 4)).toEqual([0.25, 0.5]);
    expect(splitSumHammersleyCpu(3, 4)).toEqual([0.75, 0.75]);
    expect(splitSumHammersleyCpu(0, 4)).toEqual([0, 0]);
  });

  it('specular = prefiltered (f0 A + B); level = roughness (levels - 1)', () => {
    expect(splitSumSpecularCpu([2, 1, 0.5], [0.8, 0.1], [0.04, 0.5, 1])).toEqual([
      expect.closeTo(2 * (0.032 + 0.1), 12),
      expect.closeTo(0.5, 12),
      expect.closeTo(0.45, 12),
    ]);
    expect(splitSumLevelCpu(0.5, 6)).toBe(2.5);
    expect(splitSumLevelCpu(2, 6)).toBe(5);
    // A sample covering 16 texels' worth of solid angle reads level 0.5 log2(16) + 1 = 3.
    expect(splitSumSampleLevelCpu(1 / (8 * 16 * 0.001), 8, 0.001)).toBeCloseTo(3, 10);
    // Equator texels of a 256 x 128 map cover (2 pi / 256)(pi / 128) = pi^2 / 16384 sr; at the poles
    // sin(theta) is kept at pi / (2 H).
    expect(splitSumTexelSolidAngleCpu([1, 0, 0], 256, 128)).toBeCloseTo(Math.PI ** 2 / 16384, 15);
    expect(splitSumTexelSolidAngleCpu([0, 1, 0], 256, 128)).toBeCloseTo((Math.PI ** 2 / 16384) * (Math.PI / 256), 15);
  });
});

describe('independent checks', () => {
  it('the visible-normal estimator (4096 samples) matches the D-sampled integral within 2e-3 (5e-3 at grazing nv = 0.05)', () => {
    for (const nv of [0.05, 0.3, 0.7, 1]) {
      for (const roughness of [0.1, 0.4, 0.7, 1]) {
        const [a, b] = splitSumDfgCpu(nv, roughness, 4096);
        const [qa, qb] = splitSumDfgQuadratureCpu(nv, roughness, 512);
        const bound = nv < 0.1 ? 5e-3 : 2e-3;
        expect(Math.abs(a - qa), `A at ${nv}, ${roughness}`).toBeLessThan(bound);
        expect(Math.abs(b - qb), `B at ${nv}, ${roughness}`).toBeLessThan(bound);
      }
    }
  });

  it('A + B never exceeds 1 and falls with roughness (single scattering loses energy)', () => {
    let previous = 1.0001;
    for (const roughness of [0, 0.25, 0.5, 0.75, 1]) {
      const [a, b] = splitSumDfgCpu(0.6, roughness, 2048);
      expect(a + b).toBeLessThanOrEqual(previous);
      previous = a + b;
    }
  });

  it('the prefilter of a constant environment is the constant; roughness 0 is the environment itself', () => {
    const constant = (): Vec3 => [0.7, 0.4, 0.2];
    splitSumPrefilterCpu(constant, [0, 0.6, 0.8], 0.6, 64).forEach((x, k) => expect(x).toBeCloseTo(constant()[k]!, 12));
    const linear = (d: Vec3): Vec3 => [d[0], d[1], d[2]];
    expect(splitSumPrefilterCpu(linear, [0, 1, 0], 0, 64)).toEqual([0, 1, 0]);
  });
});

describe('validation', () => {
  it('throws a RangeError naming the argument', () => {
    expect(() => splitSumDfgCpu(0, 0.5, 16)).toThrow(/splitSumDfgCpu: nv must be above 0/);
    expect(() => splitSumDfgCpu(0.5, 1.5, 16)).toThrow(/roughness must be from 0 to 1/);
    expect(() => splitSumDfgCpu(0.5, 0.5, 0)).toThrow(/sampleCount must be an integer/);
    expect(() => splitSumHammersleyCpu(4, 4)).toThrow(/i must be an integer from 0 to 3/);
  });

  it('createSplitSumIbl rejects bad options before creating anything', async () => {
    const gpu = {} as never;
    await expect(createSplitSumIbl(gpu, { size: 100 })).rejects.toThrow(/size must be a power of two from 16 to 2048, got 100/);
    await expect(createSplitSumIbl(gpu, { size: 64, levels: 7 })).rejects.toThrow(/levels must be an integer from 2 to 6, got 7/);
    await expect(createSplitSumIbl(gpu, { samples: 0 })).rejects.toThrow(/samples must be an integer from 1 to 4096/);
    await expect(createSplitSumIbl(gpu, { label: 3 as never })).rejects.toThrow(/label must be a string/);
  });
});
