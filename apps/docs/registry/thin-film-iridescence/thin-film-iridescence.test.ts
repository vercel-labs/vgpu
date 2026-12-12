/**
 * Tests of the CPU twins (`thin-film-iridescence.ts`): the contract's worked values, and identities of
 * thin-film optics that do not depend on how the twins are written (a film of zero thickness or of the
 * base's own index vanishes; a quarter-wave film of index sqrt(n) cancels the reflection at its
 * wavelength; a soap film peaks at 4 R0 / (1 + R0)^2; a conductor reduces to its Fresnel reflectance;
 * 32 wavelengths agree with a dense integral for films up to 1 um). No GPU.
 */
import { describe, expect, it } from 'vitest';

import { thinFilmFresnelCpu, thinFilmReflectanceCpu } from './thin-film-iridescence';

const fresnelNormal = (n: number) => ((1 - n) / (1 + n)) ** 2;

describe('worked values of the contract', () => {
  it('no film (thickness 0) over glass of index 1.5 at normal incidence: R = ((1 - 1.5) / (1 + 1.5))^2 = 0.04, in every channel', () => {
    expect(thinFilmReflectanceCpu(550, 1, 0, 1.33, 1.5, 0)).toBeCloseTo(0.04, 12);
    thinFilmFresnelCpu(1, 0, 1.33, [1.5, 1.5, 1.5], [0, 0, 0]).forEach((x) => expect(x).toBeCloseTo(0.04, 12));
  });

  it('a quarter-wave film of index sqrt(1.5) = 1.2247449, 112.27 nm thick, cancels the reflection of glass at 550 nm', () => {
    const eta = Math.sqrt(1.5);
    const thickness = 550 / (4 * eta);
    expect(thinFilmReflectanceCpu(550, 1, thickness, eta, 1.5, 0)).toBeLessThan(1e-12);
    // A half-wave film is absent at its wavelength: R returns to 0.04.
    expect(thinFilmReflectanceCpu(550, 1, 2 * thickness, eta, 1.5, 0)).toBeCloseTo(0.04, 10);
  });
});

describe('identities of thin-film optics', () => {
  it('a film with the base index changes nothing, at any thickness and angle', () => {
    for (const cos of [1, 0.6, 0.2]) {
      const plain = thinFilmReflectanceCpu(500, cos, 0, 1.5, 1.5, 0);
      expect(thinFilmReflectanceCpu(500, cos, 333, 1.5, 1.5, 0)).toBeCloseTo(plain, 12);
    }
  });

  it('a conductor base with no film gives its Fresnel reflectance: |(1 - n)/(1 + n)|^2 at normal incidence', () => {
    const n = 0.27;
    const k = 2.78;
    const want = ((1 - n) ** 2 + k * k) / ((1 + n) ** 2 + k * k);
    expect(thinFilmReflectanceCpu(600, 1, 0, 1.4, n, k)).toBeCloseTo(want, 12);
  });

  it('a soap film in air (index 1.33, base air) at normal incidence peaks at 4 R0 / (1 + R0)^2 for a quarter wave', () => {
    const r0 = fresnelNormal(1.33);
    const peak = (4 * r0) / (1 + r0) ** 2;
    expect(thinFilmReflectanceCpu(532, 1, 532 / (4 * 1.33), 1.33, 1, 0)).toBeCloseTo(peak, 10);
    expect(thinFilmReflectanceCpu(532, 1, 532 / (2 * 1.33), 1.33, 1, 0)).toBeLessThan(1e-12);
  });

  it('32 wavelengths agree with 2000 for films up to 1000 nm within 0.01', () => {
    for (const thickness of [0, 150, 400, 700, 1000]) {
      for (const cos of [1, 0.5]) {
        const coarse = thinFilmFresnelCpu(cos, thickness, 1.33, [1.0, 1.0, 1.0], [0, 0, 0]);
        const dense = thinFilmFresnelCpu(cos, thickness, 1.33, [1.0, 1.0, 1.0], [0, 0, 0], 2000);
        coarse.forEach((x, k) => expect(Math.abs(x - dense[k]!), `${thickness} nm, cos ${cos}, channel ${k}`).toBeLessThan(0.01));
      }
    }
  });

  it('total internal reflection inside a film of index below 1 returns 1', () => {
    expect(thinFilmReflectanceCpu(500, 0.1, 100, 0.8, 1.5, 0)).toBe(1);
  });
});

describe('validation', () => {
  it('throws a RangeError naming the argument', () => {
    expect(() => thinFilmReflectanceCpu(0, 1, 100, 1.3, 1.5, 0)).toThrow(/wavelength must be above 0/);
    expect(() => thinFilmReflectanceCpu(500, 1, -1, 1.3, 1.5, 0)).toThrow(/thickness must be 0 or more/);
    expect(() => thinFilmFresnelCpu(1, 100, 1.3, [1.5, 1.5] as never, [0, 0, 0])).toThrow(/etaBase must be three finite numbers/);
    expect(() => thinFilmFresnelCpu(1, 100, 1.3, [1.5, 1.5, 1.5], [0, 0, 0], 0)).toThrow(/samples must be an integer/);
  });
});
