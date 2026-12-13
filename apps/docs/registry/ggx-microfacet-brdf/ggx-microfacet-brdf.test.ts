/**
 * Tests of the CPU twins (`ggx-microfacet-brdf.ts`): the contract's worked values, and identities of
 * the papers that do not depend on how the twins are written (D is normalised, the visible normals
 * project to the view, the visibility is Smith G2 / (4 nl nv), the anisotropic terms reduce to the
 * isotropic ones). No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  ggxAlphaFromRoughness,
  ggxAnisotropicDistributionCpu,
  ggxAnisotropicSpecularCpu,
  ggxAnisotropicVisibilityCpu,
  ggxBurleyDiffuseCpu,
  ggxDistributionCpu,
  ggxSchlickFresnelCpu,
  ggxSchlickFresnelRgbCpu,
  ggxSmithG1Cpu,
  ggxSpecularCpu,
  ggxVisibilityCpu,
  type Vec3,
} from './ggx-microfacet-brdf';

const UP: Vec3 = [0, 0, 1];

describe('worked values of the contract', () => {
  it('D at the peak, alpha 0.25: 1 / (pi alpha^2) = 5.0929582', () => {
    expect(ggxDistributionCpu(UP, UP, 0.25)).toBeCloseTo(5.0929582, 6);
  });

  it('Vis at nv = nl = 1 is 0.25 for any alpha; at nv = nl = 0.5, alpha 0.5, it is 0.7559289', () => {
    expect(ggxVisibilityCpu(1, 1, 0.1)).toBeCloseTo(0.25, 12);
    expect(ggxVisibilityCpu(1, 1, 0.9)).toBeCloseTo(0.25, 12);
    expect(ggxVisibilityCpu(0.5, 0.5, 0.5)).toBeCloseTo(0.7559289, 7);
  });

  it('G1 at nv = 0.5, alpha 0.5 is 1 / (0.5 + sqrt(0.4375)) = 0.8610017', () => {
    expect(ggxSmithG1Cpu(0.5, 0.5)).toBeCloseTo(0.8610017, 7);
  });

  it('Schlick: f0 0.04 at cos 0.5 is 0.07; clamps the cosine', () => {
    expect(ggxSchlickFresnelCpu(0.5, 0.04)).toBeCloseTo(0.07, 12);
    expect(ggxSchlickFresnelCpu(-1, 0.04)).toBe(1);
    expect(ggxSchlickFresnelRgbCpu(0.5, [0.04, 1, 0.5])).toEqual([
      expect.closeTo(0.07, 12),
      expect.closeTo(1, 12),
      expect.closeTo(0.515625, 12),
    ]);
  });

  it('Burley: 1 / pi head on; 0.3488510 at nv = nl = 0.5, lh = 1, roughness 1', () => {
    expect(ggxBurleyDiffuseCpu(1, 1, 1, 0.5)).toBeCloseTo(1 / Math.PI, 12);
    expect(ggxBurleyDiffuseCpu(0.5, 0.5, 1, 1)).toBeCloseTo(0.348851, 6);
  });

  it('specular with N = V = L, alpha 0.25, f0 0.04: D Vis F = 5.0929582 * 0.25 * 0.04 = 0.0509296', () => {
    ggxSpecularCpu(UP, UP, UP, 0.25, [0.04, 0.04, 0.04]).forEach((x) => expect(x).toBeCloseTo(0.0509296, 7));
  });

  it('specular is 0 with the light below the surface or straight behind the view', () => {
    expect(ggxSpecularCpu(UP, UP, [0, 0.6, -0.8], 0.25, [1, 1, 1])).toEqual([0, 0, 0]);
    expect(ggxSpecularCpu(UP, [0.6, 0, 0.8], [-0.6, 0, -0.8], 0.25, [1, 1, 1])).toEqual([0, 0, 0]);
  });

  it('a half vector below the surface gives D = 0, isotropic and anisotropic (the paper)', () => {
    expect(ggxDistributionCpu(UP, [0, 0.6, -0.8], 0.5)).toBe(0);
    expect(ggxAnisotropicDistributionCpu([0, 0.6, -0.8], [0.5, 0.5])).toBe(0);
  });

  it('ggxAlphaFromRoughness squares', () => {
    expect(ggxAlphaFromRoughness(0.5)).toBe(0.25);
  });
});

/** Integrates f(direction) over the upper hemisphere (midpoint rule in cos theta and phi). */
function hemisphere(f: (m: Vec3) => number, steps = 400): number {
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const cosTheta = (i + 0.5) / steps;
    const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
    for (let j = 0; j < steps; j++) {
      const phi = ((j + 0.5) / steps) * 2 * Math.PI;
      sum += f([sinTheta * Math.cos(phi), sinTheta * Math.sin(phi), cosTheta]);
    }
  }
  return (sum * 2 * Math.PI) / (steps * steps);
}

describe('identities of the papers', () => {
  it('D is normalised: the integral of D(m) (n.m) over the hemisphere is 1 (Walter et al. 2007, eq. 4)', () => {
    for (const alpha of [0.3, 0.6, 1]) {
      expect(hemisphere((m) => ggxDistributionCpu(UP, m, alpha) * m[2])).toBeCloseTo(1, 3);
    }
  });

  it('visible normals project to the view: the integral of G1(v) max(v.m, 0) D(m) is v.n (Heitz 2014, eq. 2)', () => {
    for (const alpha of [0.3, 0.7]) {
      for (const theta of [0.2, 1.0]) {
        const v: Vec3 = [Math.sin(theta), 0, Math.cos(theta)];
        const g1 = ggxSmithG1Cpu(v[2], alpha);
        const integral = hemisphere((m) => g1 * Math.max(v[0] * m[0] + v[2] * m[2], 0) * ggxDistributionCpu(UP, m, alpha));
        expect(integral).toBeCloseTo(v[2], 3);
      }
    }
  });

  it('Vis is G2 / (4 nl nv) with the height-correlated G2 = 1 / (1 + Lambda(v) + Lambda(l)) (Heitz 2014, eq. 99)', () => {
    const lambda = (c: number, alpha: number) => (-1 + Math.sqrt(1 + (alpha * alpha * (1 - c * c)) / (c * c))) / 2;
    for (const [nv, nl, alpha] of [
      [0.3, 0.8, 0.2],
      [0.9, 0.1, 0.7],
      [0.5, 0.5, 1],
    ] as const) {
      const g2 = 1 / (1 + lambda(nv, alpha) + lambda(nl, alpha));
      expect(ggxVisibilityCpu(nv, nl, alpha)).toBeCloseTo(g2 / (4 * nv * nl), 10);
      expect(ggxSmithG1Cpu(nv, alpha)).toBeCloseTo(1 / (1 + lambda(nv, alpha)), 10);
    }
  });

  it('with ax = ay the anisotropic terms equal the isotropic ones', () => {
    const h: Vec3 = [0.3, -0.2, Math.sqrt(1 - 0.13)];
    const v: Vec3 = [0.6, 0, 0.8];
    const l: Vec3 = [0, -0.6, 0.8];
    expect(ggxAnisotropicDistributionCpu(h, [0.4, 0.4])).toBeCloseTo(ggxDistributionCpu(UP, h, 0.4), 10);
    expect(ggxAnisotropicVisibilityCpu(v, l, [0.4, 0.4])).toBeCloseTo(ggxVisibilityCpu(0.8, 0.8, 0.4), 10);
  });

  it('with ax = ay the anisotropic specular equals the isotropic one (local frame, N = up)', () => {
    const v: Vec3 = [0.6, 0, 0.8];
    const l: Vec3 = [-0.28, 0.48, 0.83];
    const len = Math.hypot(...l);
    const ln: Vec3 = [l[0] / len, l[1] / len, l[2] / len];
    const iso = ggxSpecularCpu(UP, v, ln, 0.3, [0.9, 0.6, 0.2]);
    ggxAnisotropicSpecularCpu(v, ln, [0.3, 0.3], [0.9, 0.6, 0.2]).forEach((x, i) => expect(x).toBeCloseTo(iso[i]!, 10));
    expect(ggxAnisotropicSpecularCpu(v, [0, 0.6, -0.8], [0.3, 0.3], [1, 1, 1])).toEqual([0, 0, 0]);
  });

  it('the anisotropic D is normalised too', () => {
    expect(hemisphere((m) => ggxAnisotropicDistributionCpu(m, [0.3, 0.8]) * m[2], 600)).toBeCloseTo(1, 2);
  });
});

describe('validation', () => {
  it('names the argument, and rejects alpha <= 0', () => {
    expect(() => ggxDistributionCpu(UP, UP, 0)).toThrow('ggxDistributionCpu: alpha must be above 0, got 0.');
    expect(() => ggxVisibilityCpu(Number.NaN, 1, 0.5)).toThrow('ggxVisibilityCpu: nv must be a finite number, got NaN.');
    expect(() => ggxSpecularCpu(UP, UP, [0, 0] as unknown as Vec3, 0.5, [1, 1, 1])).toThrow('ggxSpecularCpu: light must be three finite numbers');
    expect(() => ggxAnisotropicDistributionCpu(UP, [0.5, -1])).toThrow('ggxAnisotropicDistributionCpu: alpha[1] must be above 0');
    expect(() => ggxAlphaFromRoughness(-0.1)).toThrow('ggxAlphaFromRoughness: roughness must be 0 or more');
  });

  it('leaves its inputs alone', () => {
    const f0: Vec3 = [0.9, 0.6, 0.2];
    const view: Vec3 = [0.6, 0, 0.8];
    ggxSpecularCpu(UP, view, [0, 0.6, 0.8], 0.3, f0);
    expect(f0).toEqual([0.9, 0.6, 0.2]);
    expect(view).toEqual([0.6, 0, 0.8]);
  });
});
