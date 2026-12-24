/**
 * Tests of the CPU twins (`ggx-vndf-sampling.ts`): the contract's worked values, the densities against
 * what the sampler draws (a histogram over 400 000 samples), the densities' normalisation, and the
 * estimator a path tracer would use against a quadrature of the same integral. No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  ggxReflectionPdfCpu,
  ggxSampleReflectionCpu,
  ggxSampleVisibleNormalCpu,
  ggxVisibleNormalMaskingCpu,
  ggxVisibleNormalPdfCpu,
  type Vec2,
  type Vec3,
} from './ggx-vndf-sampling';

const UP: Vec3 = [0, 0, 1];

function expectClose(actual: readonly number[], expected: readonly number[], absolute: number): void {
  expected.forEach((value, i) => expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(absolute));
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Integrates f over the upper hemisphere (midpoint rule in cos theta and phi). */
function hemisphere(f: (m: Vec3) => number, steps = 500): number {
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const c = (i + 0.5) / steps;
    const s = Math.sqrt(1 - c * c);
    for (let j = 0; j < steps; j++) {
      const phi = ((j + 0.5) / steps) * 2 * Math.PI;
      sum += f([s * Math.cos(phi), s * Math.sin(phi), c]);
    }
  }
  return (sum * 2 * Math.PI) / (steps * steps);
}

describe('worked values of the contract', () => {
  it('V = up, alpha 1, u = (0.25, 0): Ne = (0.5, 0, 0.8660254), pdf = 0.8660254 / pi = 0.2756644', () => {
    const n = ggxSampleVisibleNormalCpu(UP, [1, 1], [0.25, 0]);
    expectClose(n, [0.5, 0, Math.sqrt(0.75)], 1e-12);
    expect(ggxVisibleNormalPdfCpu(UP, n, [1, 1])).toBeCloseTo(0.2756644, 7);
  });

  it('V = up, alpha 0.5, u = (0.25, 0): Ne = (0.2773501, 0, 0.9607689), pdf = 0.8075619', () => {
    const n = ggxSampleVisibleNormalCpu(UP, [0.5, 0.5], [0.25, 0]);
    expectClose(n, [0.2773501, 0, 0.9607689], 1e-7);
    expect(ggxVisibleNormalPdfCpu(UP, n, [0.5, 0.5])).toBeCloseTo(0.8075619, 6);
  });

  it('u = (0, 0) gives the stretched view direction unstretched: the normal straight up for V = up', () => {
    expectClose(ggxSampleVisibleNormalCpu(UP, [0.3, 0.7], [0, 0]), UP, 1e-12);
  });

  it('G1 of the view straight down is 1', () => {
    expect(ggxVisibleNormalMaskingCpu(UP, [0.4, 0.9])).toBe(1);
  });
});

describe('the sampler draws what the densities say', () => {
  const views: { name: string; view: Vec3; alpha: Vec2 }[] = [
    { name: 'V at 30 degrees, isotropic alpha 0.4', view: [0.5, 0, Math.sqrt(0.75)], alpha: [0.4, 0.4] },
    { name: 'V at 75 degrees, anisotropic (0.2, 0.7)', view: [Math.sin(1.31) * 0.6, Math.sin(1.31) * 0.8, Math.cos(1.31)], alpha: [0.2, 0.7] },
  ];

  for (const { name, view, alpha } of views) {
    it(`${name}: every sample faces the view, and a 10 x 16 histogram matches the integrated density`, () => {
      const next = random(1234);
      const samples = 400_000;
      const cosBins = 10;
      const phiBins = 16;
      const counts = new Float64Array(cosBins * phiBins);
      let lowest = Infinity;
      let mostTurnedAway = Infinity;
      for (let i = 0; i < samples; i++) {
        const n = ggxSampleVisibleNormalCpu(view, alpha, [next(), next()]);
        lowest = Math.min(lowest, n[2]);
        mostTurnedAway = Math.min(mostTurnedAway, n[0] * view[0] + n[1] * view[1] + n[2] * view[2]);
        const c = Math.min(cosBins - 1, Math.floor(n[2] * cosBins));
        const p = Math.min(phiBins - 1, Math.floor(((Math.atan2(n[1], n[0]) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * phiBins));
        counts[c * phiBins + p]!++;
      }
      expect(lowest).toBeGreaterThanOrEqual(0);
      expect(mostTurnedAway).toBeGreaterThanOrEqual(-1e-12);
      // Expected share of each bin: the pdf integrated over it (16 x 16 midpoints per bin).
      let chi2 = 0;
      let dof = 0;
      for (let c = 0; c < cosBins; c++) {
        for (let p = 0; p < phiBins; p++) {
          let share = 0;
          const sub = 16;
          for (let i = 0; i < sub; i++) {
            const z = (c + (i + 0.5) / sub) / cosBins;
            const s = Math.sqrt(1 - z * z);
            for (let j = 0; j < sub; j++) {
              const phi = ((p + (j + 0.5) / sub) / phiBins) * 2 * Math.PI;
              share += ggxVisibleNormalPdfCpu(view, [s * Math.cos(phi), s * Math.sin(phi), z], alpha);
            }
          }
          share *= (1 / cosBins) * ((2 * Math.PI) / phiBins) / (sub * sub);
          const expected = share * samples;
          if (expected < 20) continue;
          chi2 += (counts[c * phiBins + p]! - expected) ** 2 / expected;
          dof++;
        }
      }
      // A correct sampler gives chi2 near dof (sd sqrt(2 dof)); a wrong one gives thousands.
      expect(dof).toBeGreaterThan(30);
      expect(chi2, `chi2 ${chi2.toFixed(1)} over ${dof} bins`).toBeLessThan(dof + 6 * Math.sqrt(2 * dof) + 10);
    });
  }

  it('the normal density integrates to 1 over the hemisphere (Heitz 2018, eq. 1)', () => {
    for (const [view, alpha] of [
      [[0.6, 0, 0.8], [0.3, 0.3]],
      [[0.3, -0.9, Math.sqrt(1 - 0.9)], [0.5, 0.15]],
    ] as [Vec3, Vec2][]) {
      expect(hemisphere((m) => ggxVisibleNormalPdfCpu(view, m, alpha))).toBeCloseTo(1, 2);
    }
  });

  it('the reflection density integrates to at most 1, and to the share of samples above the surface', () => {
    const view: Vec3 = [Math.sin(1.2), 0, Math.cos(1.2)];
    const alpha: Vec2 = [0.6, 0.6];
    const integral = hemisphere((l) => ggxReflectionPdfCpu(view, l, alpha), 700);
    const next = random(77);
    let above = 0;
    const samples = 200_000;
    for (let i = 0; i < samples; i++) if (ggxSampleReflectionCpu(view, alpha, [next(), next()])[2] > 0) above++;
    expect(integral).toBeLessThanOrEqual(1.001);
    expect(integral).toBeCloseTo(above / samples, 2);
  });

  it('a path tracer estimate of the specular albedo matches the quadrature of the same integral', () => {
    // GGX specular with F = 1: BRDF nl = D G2 / (4 nv). Its integral over light directions, estimated
    // with samples of `ggxSampleReflectionCpu` weighted by 1 / pdf, against the midpoint rule.
    const alpha = 0.5;
    const view: Vec3 = [Math.sin(0.9), 0, Math.cos(0.9)];
    const lambda = (c: number) => (-1 + Math.sqrt(1 + (alpha * alpha * (1 - c * c)) / (c * c))) / 2;
    const brdfNl = (l: Vec3) => {
      if (l[2] <= 0) return 0;
      const sum: Vec3 = [view[0] + l[0], view[1] + l[1], view[2] + l[2]];
      const len = Math.hypot(...sum);
      const h: Vec3 = [sum[0] / len, sum[1] / len, sum[2] / len];
      const d = 1 - h[2] * h[2] + h[2] * h[2] * alpha * alpha;
      const D = (alpha * alpha) / (Math.PI * d * d);
      const g2 = 1 / (1 + lambda(view[2]) + lambda(l[2]));
      return (D * g2) / (4 * view[2]);
    };
    const quadrature = hemisphere(brdfNl, 800);
    const next = random(99);
    let sum = 0;
    const samples = 200_000;
    for (let i = 0; i < samples; i++) {
      const l = ggxSampleReflectionCpu(view, [alpha, alpha], [next(), next()]);
      if (l[2] <= 0) continue;
      sum += brdfNl(l) / ggxReflectionPdfCpu(view, l, [alpha, alpha]);
    }
    expect(sum / samples).toBeCloseTo(quadrature, 2);
  });
});

describe('validation', () => {
  it('names the argument and leaves the inputs alone', () => {
    const view: Vec3 = [0, 0, -1];
    expect(() => ggxSampleVisibleNormalCpu(view, [0.5, 0.5], [0.1, 0.1])).toThrow('ggxSampleVisibleNormalCpu: view.z must be above 0');
    expect(() => ggxSampleVisibleNormalCpu(UP, [0.5, 0], [0.1, 0.1])).toThrow('ggxSampleVisibleNormalCpu: alpha[1] must be above 0, got 0.');
    expect(() => ggxSampleVisibleNormalCpu(UP, [0.5, 0.5], [1, 0.1])).toThrow('ggxSampleVisibleNormalCpu: u[0] must be in [0, 1), got 1.');
    expect(() => ggxVisibleNormalPdfCpu(UP, [0, Number.NaN, 1], [0.5, 0.5])).toThrow('ggxVisibleNormalPdfCpu: normal must be 3 finite numbers');
    expect(view).toEqual([0, 0, -1]);
  });
});
