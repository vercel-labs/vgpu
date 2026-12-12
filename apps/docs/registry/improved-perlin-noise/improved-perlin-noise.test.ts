/**
 * The CPU twins of `improved-perlin-noise.ts` against the reference written from the paper
 * (`reference.ts`), the properties the paper states (zero on the lattice, value and gradient
 * continuous across cell faces), the worked values of the contract and the input validation.
 */
import { describe, expect, it } from 'vitest';

import {
  PERLIN_GRADIENTS,
  perlinFbm3Cpu,
  perlinLatticeHashCpu,
  perlinNoise2Cpu,
  perlinNoise3Cpu,
  perlinNoise3GradientCpu,
} from './improved-perlin-noise';
import { randomPoints } from './probe';
import {
  PAPER_GRADIENTS,
  fadeReference,
  latticeHashReference,
  perlinFbm3Reference,
  perlinNoise2Reference,
  perlinNoise3GradientReference,
  perlinNoise3Reference,
} from './reference';

const POINTS = randomPoints(3000, 40);

describe('improved-perlin-noise CPU twins', () => {
  it('use the paper gradients and the fade s(t) = 6t^5 - 15t^4 + 10t^3', () => {
    expect(PERLIN_GRADIENTS).toEqual(PAPER_GRADIENTS);
    expect(fadeReference(0.5)).toBe(0.5);
    expect(fadeReference(0.25)).toBeCloseTo(0.103515625, 12);
    expect(perlinLatticeHashCpu([-3, 5, 0x7fffffff], 9)).toBe(latticeHashReference(-3, 5, 0x7fffffff, 9));
  });

  it('give the worked values of the contract', () => {
    // At (0.5, 0.5, 0.5) every fade is 0.5, so the noise is the mean of the eight corner dot products.
    const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] as const;
    const mean = corners.reduce((sum, c) => {
      const g = PAPER_GRADIENTS[latticeHashReference(c[0], c[1], c[2], 0) % 16]!;
      return sum + g[0] * (0.5 - c[0]) + g[1] * (0.5 - c[1]) + g[2] * (0.5 - c[2]);
    }, 0) / 8;
    expect(perlinNoise3Cpu([0.5, 0.5, 0.5])).toBeCloseTo(mean, 14);
    expect(perlinNoise3Cpu([0.5, 0.5, 0.5])).toBeCloseTo(-0.125, 14);
    expect(perlinNoise3Cpu([3, -7, 11], 42)).toBe(0);
    expect(perlinNoise3GradientCpu([0, 0, 0])).toEqual([...PAPER_GRADIENTS[latticeHashReference(0, 0, 0, 0) % 16]!, 0]);
  });

  it('match the reference: value to 1e-12, gradient to its central differences within 1e-6', () => {
    let value = 0;
    let gradient = 0;
    for (const { p, seed } of POINTS) {
      value = Math.max(value, Math.abs(perlinNoise3Cpu(p, seed) - perlinNoise3Reference(p[0], p[1], p[2], seed)));
      value = Math.max(value, Math.abs(perlinNoise2Cpu([p[0], p[1]], seed) - perlinNoise2Reference(p[0], p[1], seed)));
      const analytic = perlinNoise3GradientCpu(p, seed);
      const numeric = perlinNoise3GradientReference(p[0], p[1], p[2], seed);
      for (let a = 0; a < 3; a += 1) gradient = Math.max(gradient, Math.abs(analytic[a]! - numeric[a]!));
      value = Math.max(value, Math.abs(analytic[3] - perlinNoise3Reference(p[0], p[1], p[2], seed)));
    }
    expect(value).toBeLessThan(1e-12);
    expect(gradient).toBeLessThan(1e-6);
  });

  it('are continuous with their gradient across cell faces, and stay inside the bound 1.0364', () => {
    let jump = 0;
    let extreme = 0;
    for (const { p, seed } of POINTS.slice(0, 1000)) {
      for (let axis = 0; axis < 3; axis += 1) {
        const below = [...p] as [number, number, number];
        const above = [...p] as [number, number, number];
        below[axis] = Math.round(p[axis]!) - 1e-9;
        above[axis] = Math.round(p[axis]!) + 1e-9;
        const a = perlinNoise3GradientCpu(below, seed);
        const b = perlinNoise3GradientCpu(above, seed);
        for (let lane = 0; lane < 4; lane += 1) jump = Math.max(jump, Math.abs(a[lane]! - b[lane]!));
      }
      extreme = Math.max(extreme, Math.abs(perlinNoise3Cpu(p, seed)));
    }
    expect(jump).toBeLessThan(1e-7);
    expect(extreme).toBeLessThanOrEqual(1.0364);
  });

  it('give another field for another seed, not a translated one', () => {
    // With the seed added to x unhashed, seed s was seed 0 moved s cells along x: equal everywhere.
    let differing = 0;
    let sumAB = 0;
    let sumAA = 0;
    let sumBB = 0;
    for (const { p } of POINTS.slice(0, 1000)) {
      for (const s of [1, 7]) {
        const a = perlinNoise3Cpu(p, s);
        const b = perlinNoise3Cpu([p[0] + s, p[1], p[2]], 0);
        if (Math.abs(a - b) > 1e-6) differing += 1;
      }
      const a = perlinNoise3Cpu(p, 0);
      const b = perlinNoise3Cpu(p, 1);
      sumAB += a * b;
      sumAA += a * a;
      sumBB += b * b;
    }
    expect(differing).toBeGreaterThan(1900);
    // Seeds 0 and 1 are uncorrelated at the same point.
    expect(Math.abs(sumAB / Math.sqrt(sumAA * sumBB))).toBeLessThan(0.08);
  });

  it('sum octaves with their own seeds and weights', () => {
    for (const { p, seed } of POINTS.slice(0, 300)) {
      expect(perlinFbm3Cpu(p, { seed })).toBeCloseTo(perlinFbm3Reference(p[0], p[1], p[2], 5, 2, 0.5, seed), 12);
      expect(perlinFbm3Cpu(p, { seed, octaves: 2, lacunarity: 3, gain: 0.25 })).toBeCloseTo(
        perlinFbm3Reference(p[0], p[1], p[2], 2, 3, 0.25, seed),
        12,
      );
    }
    expect(perlinFbm3Cpu([0.3, 0.2, 0.1], { octaves: 1 })).toBe(perlinNoise3Cpu([0.3, 0.2, 0.1]));
    expect(perlinFbm3Cpu([0.3, 0.2, 0.1], { octaves: 0 })).toBe(0);
  });

  it('throw a RangeError naming the field on wrong input', () => {
    expect(() => perlinNoise3Cpu([0, Number.NaN, 0])).toThrow(/improved-perlin-noise: p\[1\] must be a finite number/);
    expect(() => perlinNoise3Cpu([0, 0] as unknown as [number, number, number])).toThrow(/p must be a list of 3 numbers/);
    expect(() => perlinNoise2Cpu([0, 0], -1)).toThrow(/seed must be an integer/);
    expect(() => perlinFbm3Cpu([0, 0, 0], { octaves: 2.5 })).toThrow(/options.octaves/);
    expect(() => perlinFbm3Cpu([0, 0, 0], { lacunarity: 0 })).toThrow(/options.lacunarity/);
    expect(() => perlinFbm3Cpu([0, 0, 0], { gain: Infinity })).toThrow(/options.gain/);
  });
});
