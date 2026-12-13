/**
 * Tests of the CPU twins (`sh-irradiance.ts`): the contract's worked values, and identities of the
 * paper that do not depend on how the twins are written (the basis is orthonormal; for an environment
 * of band 2 or less, nine coefficients give the exact irradiance, checked against a brute-force
 * integral of L(w) max(N.w, 0)). No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  SH_L2_BYTES,
  shBasis9Cpu,
  shCoefficientsFromFloats,
  shEquirectDirectionCpu,
  shEquirectUvCpu,
  shIrradianceCpu,
  shL2Uniform,
  shProjectCpu,
  shRadianceCpu,
  type ShCoefficients,
  type Vec3,
} from './sh-irradiance';

/** An equirectangular image of a radiance function, rgb + 1 per texel. */
function image(width: number, height: number, radiance: (d: Vec3) => Vec3): Float64Array {
  const pixels = new Float64Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const value = radiance(shEquirectDirectionCpu((column + 0.5) / width, (row + 0.5) / height));
      pixels.set([...value, 1], (row * width + column) * 4);
    }
  }
  return pixels;
}

const zeros = (): ShCoefficients => Array.from({ length: 9 }, (): Vec3 => [0, 0, 0]);

describe('worked values of the contract', () => {
  it('constant radiance 1: L00 = sqrt(4 pi) = 3.5449077, the rest 0, E = pi in every direction', () => {
    const sh = shProjectCpu(image(256, 128, () => [1, 1, 1]), 256, 128);
    expect(sh[0]![0]).toBeCloseTo(3.5449077, 6);
    // The rest is the quadrature error of 256 x 128 texel centres.
    for (let i = 1; i < 9; i++) expect(Math.abs(sh[i]![0])).toBeLessThan(5e-4);
    for (const n of [[0, 0, 1], [1, 0, 0], [0, -1, 0], [0.6, 0, 0.8]] as Vec3[]) expect(shIrradianceCpu(sh, n)[1]).toBeCloseTo(Math.PI, 3);
  });

  it('cosine lobe L = max(z, 0): L00 = 0.8862269, L10 = 1.0233267, L20 = 0.4954159; E(+z) = 2.0780326 (exact 2 pi / 3 = 2.0943951)', () => {
    const sh = zeros();
    sh[0] = [0.8862269, 0.8862269, 0.8862269];
    sh[2] = [1.0233267, 1.0233267, 1.0233267];
    sh[6] = [0.4954159, 0.4954159, 0.4954159];
    expect(shIrradianceCpu(sh, [0, 0, 1])[0]).toBeCloseTo(2.0780326, 6);
    expect(shIrradianceCpu(sh, [0, 0, -1])[0]).toBeCloseTo(-0.0163625, 6);
    const projected = shProjectCpu(image(512, 256, (d) => [Math.max(d[2], 0), 0, 0]), 512, 256);
    expect(projected[0]![0]).toBeCloseTo(0.8862269, 4);
    expect(projected[2]![0]).toBeCloseTo(1.0233267, 4);
    expect(projected[6]![0]).toBeCloseTo(0.4954159, 4);
  });

  it('the basis at +z is (Y00, 0, sqrt(3 / 4pi), 0, 0, 0, 2 sqrt(5 / 16pi), 0, 0)', () => {
    const y = shBasis9Cpu([0, 0, 1]);
    expect(y[0]).toBeCloseTo(0.2820948, 7);
    expect(y[2]).toBeCloseTo(0.4886025, 7);
    expect(y[6]).toBeCloseTo(0.6307831, 7);
    [1, 3, 4, 5, 7, 8].forEach((i) => expect(y[i]).toBe(0));
  });
});

describe('identities of the paper', () => {
  it('the basis is orthonormal: projecting Y_j gives the unit vector j', () => {
    for (let j = 0; j < 9; j++) {
      const sh = shProjectCpu(image(256, 128, (d) => [shBasis9Cpu(d)[j]!, 0, 0]), 256, 128);
      for (let i = 0; i < 9; i++) expect(sh[i]![0], `<Y${i}, Y${j}>`).toBeCloseTo(i === j ? 1 : 0, 3);
    }
  });

  it('for a band-2 environment the irradiance equals the brute-force integral of L max(N.w, 0)', () => {
    const radiance = (d: Vec3): Vec3 => [1 + 0.5 * d[1] + 0.8 * d[0] * d[2], 0.3 + 0.2 * (d[0] * d[0] - d[1] * d[1]), 0.6 - 0.4 * d[2] + 0.5 * d[2] * d[2]];
    const width = 512;
    const height = 256;
    const sh = shProjectCpu(image(width, height, radiance), width, height);
    for (const n of [[0, 0, 1], [0, 1, 0], [-0.48, 0.6, 0.64], [0.8, -0.6, 0]] as Vec3[]) {
      const brute: Vec3 = [0, 0, 0];
      for (let row = 0; row < height; row++) {
        const solidAngle = ((2 * Math.PI) / width) * (Math.cos((Math.PI * row) / height) - Math.cos((Math.PI * (row + 1)) / height));
        for (let column = 0; column < width; column++) {
          const d = shEquirectDirectionCpu((column + 0.5) / width, (row + 0.5) / height);
          const cos = Math.max(d[0] * n[0] + d[1] * n[1] + d[2] * n[2], 0);
          const l = radiance(d);
          for (let k = 0; k < 3; k++) brute[k] += l[k]! * cos * solidAngle;
        }
      }
      const e = shIrradianceCpu(sh, n);
      for (let k = 0; k < 3; k++) expect(Math.abs(e[k]! - brute[k]!), `channel ${k} at ${n}`).toBeLessThan(2e-3 * Math.max(1, brute[k]!));
    }
  });

  it('the band-limited radiance of a band-2 environment reproduces it', () => {
    const radiance = (d: Vec3): Vec3 => [1 + 0.5 * d[1], 0.2 * d[0] * d[2], 0.3 * (3 * d[2] * d[2] - 1)];
    const sh = shProjectCpu(image(256, 128, radiance), 256, 128);
    const d: Vec3 = [0.36, 0.48, 0.8];
    shRadianceCpu(sh, d).forEach((x, k) => expect(x).toBeCloseTo(radiance(d)[k]!, 3));
  });

  it('equirect direction and uv are inverses; u = 0.5 looks along -z, v = 0 straight up', () => {
    expect(shEquirectDirectionCpu(0.5, 0.5).map((x) => +x.toFixed(12))).toEqual([0, 0, -1]);
    expect(shEquirectDirectionCpu(0.75, 0.5)[0]).toBeCloseTo(1, 12);
    expect(shEquirectDirectionCpu(0.3, 0)[1]).toBeCloseTo(1, 12);
    const [u, v] = shEquirectUvCpu(shEquirectDirectionCpu(0.2, 0.7));
    expect(u).toBeCloseTo(0.2, 12);
    expect(v).toBeCloseTo(0.7, 12);
  });
});

describe('builders and validation', () => {
  it('shL2Uniform pads to vec4 and shCoefficientsFromFloats reads it back', () => {
    const sh = zeros().map((_, i): Vec3 => [i, i + 0.5, -i]);
    const value = shL2Uniform(sh);
    expect(value.coefficients[3]).toEqual([3, 3.5, -3, 0]);
    expect(shCoefficientsFromFloats(new Float32Array(value.coefficients.flat()))).toEqual(sh);
    expect(SH_L2_BYTES).toBe(9 * 16);
  });

  it('throws a RangeError naming the argument, before computing anything', () => {
    expect(() => shIrradianceCpu(zeros().slice(1), [0, 0, 1])).toThrow(/shIrradianceCpu: coefficients must be nine/);
    expect(() => shIrradianceCpu(zeros(), [0, 0, Number.NaN])).toThrow(/shIrradianceCpu: normal must be three finite numbers/);
    const bad = zeros();
    bad[4] = [0, 1, Number.POSITIVE_INFINITY];
    expect(() => shL2Uniform(bad)).toThrow(/coefficients\[4\]/);
    expect(() => shProjectCpu(new Float32Array(10), 4, 2)).toThrow(/pixels must hold width \* height \* channels = 32/);
    expect(() => shProjectCpu(new Float32Array(32), 4.5, 2)).toThrow(/width must be a positive integer/);
    expect(() => shCoefficientsFromFloats(new Float32Array(35))).toThrow(/36 floats/);
  });
});
