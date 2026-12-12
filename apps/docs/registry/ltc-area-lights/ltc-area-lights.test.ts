/**
 * Tests of the CPU twins (`ltc-area-lights.ts`): the contract's worked values, and checks that do not
 * depend on how the twins are written: the diffuse integral equals Lambert's closed form and a
 * brute-force quadrature over the light's area (including lights cut by the horizon); the specular
 * integral with the authors' tables approximates a brute-force integral of the GGX BRDF of
 * ggx-microfacet-brdf over the light; the decoded tables hold the published values. No GPU.
 */
import { describe, expect, it } from 'vitest';

import { ggxSpecularCpu } from '../ggx-microfacet-brdf/ggx-microfacet-brdf';
import {
  LTC_IDENTITY,
  ltcDecodeTable,
  ltcInverseMatrixCpu,
  ltcPolygonLightCpu,
  ltcRectLightCpu,
  ltcSpecularScaleCpu,
  ltcTableSampleCpu,
  ltcTableUvCpu,
  type Vec3,
} from './ltc-area-lights';
import { LTC_AMPLITUDE_TABLE, LTC_MATRIX_TABLE } from './ltc-tables';

const matrixTable = ltcDecodeTable(LTC_MATRIX_TABLE);
const amplitudeTable = ltcDecodeTable(LTC_AMPLITUDE_TABLE);

/** Lambert's form factor of an a x b rectangle centred above the point at height h (half sizes x = a/2h, y = b/2h). */
function lambertCentred(halfA: number, halfB: number, h: number): number {
  const x = halfA / h;
  const y = halfB / h;
  return (2 / Math.PI) * ((x / Math.sqrt(1 + x * x)) * Math.atan(y / Math.sqrt(1 + x * x)) + (y / Math.sqrt(1 + y * y)) * Math.atan(x / Math.sqrt(1 + y * y)));
}

/** The integral over a rectangle light of f(direction) cos_light / r^2 dA, by the midpoint rule. */
function overLight(position: Vec3, centre: Vec3, halfX: Vec3, halfY: Vec3, f: (l: Vec3) => number, n = 400): number {
  const area = 4 * Math.hypot(...halfX) * Math.hypot(...halfY);
  const lightNormal = (() => {
    const c: Vec3 = [halfX[1] * halfY[2] - halfX[2] * halfY[1], halfX[2] * halfY[0] - halfX[0] * halfY[2], halfX[0] * halfY[1] - halfX[1] * halfY[0]];
    const len = Math.hypot(...c);
    return c.map((x) => x / len) as Vec3;
  })();
  let sum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const s = ((i + 0.5) / n) * 2 - 1;
      const t = ((j + 0.5) / n) * 2 - 1;
      const p: Vec3 = [0, 1, 2].map((k) => centre[k]! + s * halfX[k]! + t * halfY[k]! - position[k]!) as Vec3;
      const r2 = p[0] ** 2 + p[1] ** 2 + p[2] ** 2;
      const l = p.map((x) => x / Math.sqrt(r2)) as Vec3;
      const cosLight = -(l[0] * lightNormal[0] + l[1] * lightNormal[1] + l[2] * lightNormal[2]);
      if (cosLight > 0) sum += (f(l) * cosLight) / r2;
    }
  }
  return (sum * area) / (n * n);
}

const UP: Vec3 = [0, 1, 0];

describe('worked values of the contract', () => {
  it('a 2 x 2 square 1 above the point, facing it: (2/pi) 2 (1/sqrt 2) atan(1/sqrt 2) = 0.5541264; seen from behind: 0', () => {
    expect(ltcRectLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [0, 1, 0], [1, 0, 0], [0, 0, 1], false)).toBeCloseTo(0.5541264, 7);
    expect(ltcRectLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [0, 1, 0], [0, 0, 1], [1, 0, 0], false)).toBe(0);
    expect(ltcRectLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [0, 1, 0], [0, 0, 1], [1, 0, 0], true)).toBeCloseTo(0.5541264, 7);
  });

  it('the table texel at roughness 0, head on, is the identity scaled: (1, 0, 0, 2e-5) and amplitude (1, 0, 0, 0)', () => {
    expect(Array.from(matrixTable.slice(0, 3))).toEqual([1, 0, 0]);
    expect(matrixTable[3]).toBeCloseTo(2e-5, 6);
    expect(amplitudeTable[0]).toBe(1);
    expect(ltcTableUvCpu(0, 1)).toEqual([0.5 / 64, 0.5 / 64]);
    expect(ltcTableUvCpu(1, 0)).toEqual([1 - 0.5 / 64, 1 - 0.5 / 64]);
  });
});

describe('the diffuse integral (identity matrix)', () => {
  it("equals Lambert's closed form for centred rectangles", () => {
    for (const [a, b, h] of [
      [0.5, 0.5, 1],
      [2, 0.3, 0.7],
      [100, 100, 1],
    ] as const) {
      expect(ltcRectLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [0, h, 0], [a, 0, 0], [0, 0, b], false)).toBeCloseTo(lambertCentred(a, b, h), 9);
    }
  });

  it('equals a quadrature of cos / pi over tilted lights, also when the horizon cuts them', () => {
    const cases: [Vec3, Vec3, Vec3, Vec3][] = [
      [[0.6, 0.8, 0], [1.2, 1.5, 0.3], [0.4, 0, 0.3], [-0.2, 0.5, 0.27]],
      [[0, 1, 0], [1.5, 0.2, 0], [0, 0.8, 0], [0, 0, 1]],
      [[0, 0.8, 0.6], [0.3, 0.4, 2], [1, 0, 0], [0, 0.6, -0.3]],
    ];
    for (const [normal, centre, hx, hy] of cases) {
      // Make the light face the point: halfX x halfY must point towards it.
      const c: Vec3 = [hx[1] * hy[2] - hx[2] * hy[1], hx[2] * hy[0] - hx[0] * hy[2], hx[0] * hy[1] - hx[1] * hy[0]];
      const facing = c[0] * centre[0] + c[1] * centre[1] + c[2] * centre[2] < 0;
      const [x, y] = facing ? [hx, hy] : [hy, hx];
      const want = overLight([0, 0, 0], centre, x, y, (l) => Math.max(0, l[0] * normal[0] + l[1] * normal[1] + l[2] * normal[2]) / Math.PI);
      expect(ltcRectLightCpu(normal, [0, 0.6, 0.8], [0, 0, 0], LTC_IDENTITY, centre, x, y, false)).toBeCloseTo(want, 4);
    }
  });

  it('a polygon of 8 vertices (a regular octagon) matches its quadrature too', () => {
    const vertices = Array.from({ length: 8 }, (_, i): Vec3 => [0.7 * Math.cos((i * Math.PI) / 4), 1, 0.7 * Math.sin((i * Math.PI) / 4)]);
    const e = ltcPolygonLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, vertices, false);
    // Octagon of circumradius 0.7: between the inscribed disc (r = 0.7 cos(pi/8)) and the circumscribed one.
    const disc = (r: number) => (r * r) / (1 + r * r);
    expect(e).toBeGreaterThan(disc(0.7 * Math.cos(Math.PI / 8)));
    expect(e).toBeLessThan(disc(0.7));
  });
});

describe('the specular integral with the fitted tables', () => {
  /** LTC with the tables against a brute-force integral of the GGX BRDF of ggx-microfacet-brdf over the light. */
  function relativeError(roughness: number, view: Vec3): { ltc: number; brute: number; error: number } {
    const position: Vec3 = [0, 0, 0];
    const normal: Vec3 = [0, 1, 0];
    const centre: Vec3 = [0, 1.2, -1.2];
    const hx: Vec3 = [0.6, 0, 0];
    const hy: Vec3 = [0, 0.4, 0.4];
    const brute = overLight(position, centre, hx, hy, (l) => {
      const nl = Math.max(0, l[1]);
      return nl > 0 ? ggxSpecularCpu(normal, view, l, roughness * roughness, [1, 1, 1])[0] * nl : 0;
    }, 300);
    const uv = ltcTableUvCpu(roughness, view[1]);
    const minv = ltcInverseMatrixCpu(ltcTableSampleCpu(matrixTable, uv));
    const t2 = ltcTableSampleCpu(amplitudeTable, uv);
    const ltc = ltcRectLightCpu(normal, view, position, minv, centre, hx, hy, false) * ltcSpecularScaleCpu(t2, [1, 1, 1])[0];
    return { ltc, brute, error: (ltc - brute) / brute };
  }

  const ROUGHNESS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

  it('approximates brute-force GGX where the lobe reaches the light: views up to 60 degrees, in the light plane, within 8%', () => {
    // The view on the far side of the normal from the light, so the reflection lobe points at it. The
    // error is the fit's, not the code's (the diffuse tests check the integral itself): measured worst
    // 6.8% at roughness 0.6; 8% is that with a margin, not a derived bound.
    let worst = 0;
    for (const roughness of ROUGHNESS) {
      for (const degrees of [0, 20, 40, 60]) {
        const t = (degrees * Math.PI) / 180;
        const { error } = relativeError(roughness, [0, Math.cos(t), Math.sin(t)]);
        worst = Math.max(worst, Math.abs(error));
        expect(Math.abs(error), `roughness ${roughness}, view ${degrees} degrees`).toBeLessThan(0.08);
      }
    }
    console.info(`[ltc-area-lights] lobe on the light, views 0 to 60 degrees: worst relative error ${worst.toFixed(4)}`);
  });

  it('records, without asserting, the error at grazing views (75 and 85 degrees): the fit is darker there for smooth surfaces', () => {
    for (const roughness of ROUGHNESS) {
      const row = [75, 85].map((degrees) => {
        const t = (degrees * Math.PI) / 180;
        return `${degrees} deg ${(relativeError(roughness, [0, Math.cos(t), Math.sin(t)]).error * 100).toFixed(1)}%`;
      });
      console.info(`[ltc-area-lights] grazing, roughness ${roughness}: ${row.join(', ')}`);
    }
  });
});

describe('validation', () => {
  it('throws a RangeError naming the argument', () => {
    expect(() => ltcPolygonLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [[0, 1, 0], [1, 1, 0]], false)).toThrow(/vertices must hold 3 to 8 points, got 2/);
    expect(() => ltcRectLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [0, 1, Number.NaN], [1, 0, 0], [0, 0, 1], false)).toThrow(/centre must be three finite numbers/);
    expect(() => ltcPolygonLightCpu(UP, UP, [0, 0, 0], LTC_IDENTITY, [[0, 1, 0], [1, 1, 0], [1, 1, 'x' as never]], false)).toThrow(/vertices\[2\]/);
  });
});
