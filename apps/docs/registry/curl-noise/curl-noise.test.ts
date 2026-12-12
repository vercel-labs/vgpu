/**
 * The CPU twin of `curl-noise.ts` against the reference written from the paper (`reference.ts`), the
 * property the paper builds it for (no divergence), the worked value of the contract and the input
 * validation.
 */
import { describe, expect, it } from 'vitest';

import { perlinNoise3GradientCpu } from '../improved-perlin-noise/improved-perlin-noise';
import { curlNoise3Cpu } from './curl-noise';
import { randomInputs } from './probe';
import { curlNoise3Reference } from './reference';

const INPUTS = randomInputs(1500, 20);

describe('curl-noise CPU twin', () => {
  it('gives the worked value of the contract: at time 0 the curl of the three seeded gradients', () => {
    const p = [0.25, 0.5, 0.75] as const;
    const [g0, g1, g2] = [0, 1, 2].map((s) => perlinNoise3GradientCpu(p, s));
    expect(curlNoise3Cpu(p)).toEqual([g2![1] - g1![2], g0![2] - g2![0], g1![0] - g0![1]]);
    // At a lattice point every component's gradient is its lattice gradient (integers), so the curl is an integer vector.
    expect(curlNoise3Cpu([2, -1, 5]).every(Number.isInteger)).toBe(true);
  });

  it('matches the curl of the reference potential to 1e-6', () => {
    let max = 0;
    for (const { p, time, seed } of INPUTS) {
      const twin = curlNoise3Cpu(p, time, seed);
      const reference = curlNoise3Reference(p, time, seed);
      for (let a = 0; a < 3; a += 1) max = Math.max(max, Math.abs(twin[a]! - reference[a]!));
    }
    expect(max).toBeLessThan(1e-6);
  });

  it('has no divergence: central differences of the velocity sum to about 0', () => {
    const h = 1e-5;
    let worst = 0;
    let typical = 0;
    for (const { p, time, seed } of INPUTS.slice(0, 500)) {
      let divergence = 0;
      for (let a = 0; a < 3; a += 1) {
        const plus = [...p] as [number, number, number];
        const minus = [...p] as [number, number, number];
        plus[a] += h;
        minus[a] -= h;
        const slope = (curlNoise3Cpu(plus, time, seed)[a]! - curlNoise3Cpu(minus, time, seed)[a]!) / (2 * h);
        divergence += slope;
        typical = Math.max(typical, Math.abs(slope));
      }
      worst = Math.max(worst, Math.abs(divergence));
    }
    // The single derivatives reach several units; their sum stays at finite-difference noise.
    expect(typical).toBeGreaterThan(1);
    expect(worst).toBeLessThan(1e-4);
  });

  it('takes its three potential components from independent fields, not shifted copies', () => {
    // With an unhashed seed, component i was component 0 moved i cells along x.
    let same = 0;
    for (const { p } of INPUTS.slice(0, 500)) {
      const a = perlinNoise3GradientCpu([p[0], p[1], p[2]], 1)[3];
      const b = perlinNoise3GradientCpu([p[0] + 1, p[1], p[2]], 0)[3];
      if (Math.abs(a - b) < 1e-9) same += 1;
    }
    expect(same).toBeLessThan(25);
  });

  it('moves with time and changes with the seed', () => {
    const p = [1.3, 2.7, -0.4] as const;
    expect(curlNoise3Cpu(p, 1)).not.toEqual(curlNoise3Cpu(p, 0));
    expect(curlNoise3Cpu(p, 0, 3)).not.toEqual(curlNoise3Cpu(p, 0, 0));
  });

  it('throws a RangeError naming the field on wrong input', () => {
    expect(() => curlNoise3Cpu([0, 0, Number.NaN])).toThrow(/curl-noise: position\[2\] must be a finite number/);
    expect(() => curlNoise3Cpu([0, 0, 0], Infinity)).toThrow(/time must be a finite number/);
    expect(() => curlNoise3Cpu([0, 0, 0], 0, -2)).toThrow(/seed must be an integer/);
  });
});
