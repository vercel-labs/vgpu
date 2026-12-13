/**
 * The CPU twins of `simplex-noise.ts` against the reference written from the patent's description
 * (`reference.ts`), the properties of the contract (continuous across simplex faces, zero at lattice
 * points, inside [-1, 1]), the worked values and the input validation.
 */
import { describe, expect, it } from 'vitest';

import {
  SIMPLEX_RADIUS_SQUARED,
  simplexHashCpu,
  simplexNoise2Cpu,
  simplexNoise3Cpu,
  simplexNoise3GradientCpu,
  simplexNoise4Cpu,
} from './simplex-noise';
import { randomPoints } from './probe';
import {
  GRADIENTS_2D,
  GRADIENTS_3D,
  GRADIENTS_4D,
  KERNEL_RADIUS_SQUARED,
  latticeHashReference,
  simplexGradientReference,
  simplexNoiseReference,
} from './reference';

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

  it('are continuous: every lattice vertex outside the simplex holding a point is at least r away', () => {
    // A vertex's kernel must vanish wherever that vertex is not a corner of the containing simplex, or the noise
    // jumps when the point crosses into a simplex without it. Checked for the radius both the twin and the
    // reference use, over the vertices of the neighbouring cells (offsets -1..2 per axis).
    expect(SIMPLEX_RADIUS_SQUARED).toBe(KERNEL_RADIUS_SQUARED);
    let nearest = Infinity;
    for (const { p } of POINTS.slice(0, 600)) {
      for (const n of [2, 3, 4]) {
        const x = p.slice(0, n);
        const F = (Math.sqrt(n + 1) - 1) / n;
        const G = (1 - 1 / Math.sqrt(n + 1)) / n;
        const cell = x.map((v) => Math.floor(v + x.reduce((a, b) => a + b, 0) * F));
        const d0 = x.map((v, a) => v - cell[a]! + cell.reduce((q, c) => q + c, 0) * G);
        const order = [...d0.keys()].sort((a, b) => d0[b]! - d0[a]! || a - b);
        const corners = new Set<string>();
        const step = new Array<number>(n).fill(0);
        corners.add(step.join(','));
        for (const axis of order) {
          step[axis]! += 1;
          corners.add(step.join(','));
        }
        for (let code = 0; code < 4 ** n; code += 1) {
          const offset = Array.from({ length: n }, (_, a) => Math.floor(code / 4 ** a) % 4 - 1);
          if (corners.has(offset.join(','))) continue;
          const sum = offset.reduce((q, o) => q + o, 0);
          const d2 = d0.reduce((q, v, a) => q + (v - offset[a]! + sum * G) ** 2, 0);
          nearest = Math.min(nearest, d2);
        }
      }
    }
    expect(nearest).toBeGreaterThanOrEqual(SIMPLEX_RADIUS_SQUARED);
  });

  it('are continuous across simplex faces, where the corner set changes', () => {
    // On the face d0.x = d0.y (equal coordinates give equal skewed offsets) the second corner switches axis.
    let jump = 0;
    for (const { p } of POINTS.slice(0, 800)) {
      for (const n of [2, 3, 4]) {
        const x = p.slice(0, n);
        x[1] = x[0]!;
        const a = x.map((v, i) => (i === 0 ? v + 1e-9 : i === 1 ? v - 1e-9 : v));
        const b = x.map((v, i) => (i === 0 ? v - 1e-9 : i === 1 ? v + 1e-9 : v));
        jump = Math.max(jump, Math.abs(simplexNoiseReference(a) - simplexNoiseReference(b)));
      }
    }
    expect(jump).toBeLessThan(1e-6);
  });

  it('give another field for another seed, not a translated one', () => {
    const G3 = 1 / 6;
    let differing = 0;
    for (const { p } of POINTS.slice(0, 1000)) {
      // With the seed added to the first lattice coordinate unhashed, seed s was seed 0 moved by the unskewed (s, 0, 0).
      const shifted: [number, number, number] = [p[0] + 5 - 5 * G3, p[1] - 5 * G3, p[2] - 5 * G3];
      if (Math.abs(simplexNoise3Cpu([p[0], p[1], p[2]], 5) - simplexNoise3Cpu(shifted, 0)) > 1e-6) differing += 1;
    }
    expect(differing).toBeGreaterThan(950);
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
