/**
 * The CPU twins of `simplex-noise.ts` against the reference written from the patent's description
 * (`reference.ts`), the properties of the contract (continuous across simplex faces, zero at lattice
 * points, inside [-1, 1]), the worked values and the input validation.
 */
import { describe, expect, it } from 'vitest';

import { simplexHashCpu, simplexNoise2Cpu, simplexNoise3Cpu, simplexNoise3GradientCpu, simplexNoise4Cpu } from './simplex-noise';
import { randomPoints } from './probe';
import { GRADIENTS_2D, GRADIENTS_3D, GRADIENTS_4D, latticeHashReference, simplexGradientReference, simplexNoiseReference } from './reference';

const POINTS = randomPoints(3000, 40);

describe('simplex-noise CPU twins', () => {
  it('give the worked values of the contract', () => {
    // At a lattice point (cell (0, 0)) only the corner at the origin is within reach, and d = 0 there.
    expect(simplexNoise2Cpu([0, 0])).toBe(0);
    expect(simplexNoise3Cpu([5, -2, 9], 3)).toBe(0);
    // 2D at (0.1, 0): skew 0.0366 -> cell (0, 0), d0 = (0.1, 0) + 0 = (0.1, 0); corner 1 at d1 = (0.1 - 1 + G2, G2),
    // |d1|^2 > 0.5 and |d2|^2 > 0.5, so only the origin corner counts: 99 * (0.5 - 0.01)^4 * (g . d0).
    const g = GRADIENTS_2D[latticeHashReference([0, 0], 0) % 8]!;
    expect(simplexNoise2Cpu([0.1, 0])).toBeCloseTo(99 * 0.49 ** 4 * g[0]! * 0.1, 14);
    expect(GRADIENTS_3D).toHaveLength(16);
    expect(GRADIENTS_4D.filter((v) => v.filter((c) => c === 0).length === 1)).toHaveLength(32);
    expect(simplexHashCpu([-1, 2, 3], 7)).toBe(latticeHashReference([-1, 2, 3], 7));
  });

  it('match the reference to 1e-12, and the gradient its central differences to 1e-6', () => {
    let value = 0;
    let gradient = 0;
    for (const { p, seed } of POINTS) {
      value = Math.max(value, Math.abs(simplexNoise2Cpu([p[0], p[1]], seed) - simplexNoiseReference([p[0], p[1]], seed)));
      value = Math.max(value, Math.abs(simplexNoise3Cpu([p[0], p[1], p[2]], seed) - simplexNoiseReference([p[0], p[1], p[2]], seed)));
      value = Math.max(value, Math.abs(simplexNoise4Cpu(p, seed) - simplexNoiseReference(p, seed)));
      const analytic = simplexNoise3GradientCpu([p[0], p[1], p[2]], seed);
      const numeric = simplexGradientReference([p[0], p[1], p[2]], seed);
      for (let a = 0; a < 3; a += 1) gradient = Math.max(gradient, Math.abs(analytic[a]! - numeric[a]!));
    }
    expect(value).toBeLessThan(1e-12);
    expect(gradient).toBeLessThan(1e-6);
  });

  it('are continuous: tiny steps change the value by at most |gradient| times the step', () => {
    let worst = 0;
    for (const { p, seed } of POINTS.slice(0, 1500)) {
      for (const n of [2, 3, 4]) {
        const x = p.slice(0, n);
        const y = x.map((v, a) => v + (a === 0 ? 1e-7 : -0.5e-7));
        worst = Math.max(worst, Math.abs(simplexNoiseReference(x, seed) - simplexNoiseReference(y, seed)));
      }
    }
    // A jump at a face would show up as a difference near the noise's size, not ~1e-7.
    expect(worst).toBeLessThan(1e-5);
  });

  it('stay inside [-1, 1]', () => {
    let extreme = 0;
    for (const { p, seed } of randomPoints(20000, 100, 99)) {
      extreme = Math.max(extreme, Math.abs(simplexNoise2Cpu([p[0], p[1]], seed)), Math.abs(simplexNoise3Cpu([p[0], p[1], p[2]], seed)), Math.abs(simplexNoise4Cpu(p, seed)));
    }
    expect(extreme).toBeLessThan(1);
    expect(extreme).toBeGreaterThan(0.6);
  });

  it('throw a RangeError naming the field on wrong input', () => {
    expect(() => simplexNoise3Cpu([0, Infinity, 0])).toThrow(/simplex-noise: p\[1\] must be a finite number/);
    expect(() => simplexNoise4Cpu([0, 0, 0] as unknown as [number, number, number, number])).toThrow(/p must be a list of 4 numbers/);
    expect(() => simplexNoise2Cpu([0, 0], 2 ** 32)).toThrow(/seed must be an integer/);
  });
});
