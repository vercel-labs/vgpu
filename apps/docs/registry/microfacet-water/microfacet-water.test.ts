/**
 * Tests of the CPU twins and of `microfacetWaterUniform`, written from contract sections 3 to 5. The
 * only draw is the one that reads the members of the uniform back on the native adapter; it is
 * skipped with a message when none is available.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  MICROFACET_WATER_DEFAULTS,
  microfacetWaterColorCpu,
  microfacetWaterFilteredRoughnessCpu,
  microfacetWaterFresnelCpu,
  microfacetWaterReflectCpu,
  microfacetWaterSunSpecularCpu,
  microfacetWaterUniform,
  microfacetWaterWaterCpu,
  type MicrofacetWaterLight,
  type MicrofacetWaterOptions,
} from './microfacet-water';
import { MODE_MEMBERS, randomCases, runProbe, type NodeGpu } from './probe';

type Vec3 = [number, number, number];

const options = (overrides: Partial<MicrofacetWaterOptions> = {}): MicrofacetWaterOptions => ({
  ...MICROFACET_WATER_DEFAULTS,
  ...overrides,
});
const light = (overrides: Partial<MicrofacetWaterLight> = {}): MicrofacetWaterLight => ({
  sunDirection: [0, 1, 0],
  sunLight: [1, 1, 1],
  skyReflection: [0.2, 0.2, 0.2],
  skyAmbient: [0.1, 0.1, 0.1],
  ...overrides,
});
const UP: Vec3 = [0, 1, 0];

function expectClose(actual: readonly number[], expected: readonly number[], relative: number, absolute = 0): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => {
    expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(
      relative * Math.abs(value) + absolute,
    );
  });
}

describe('worked values of the contract', () => {
  it('Fresnel: 0.02 looking down, 0.050625 at nv = 0.5, 1 at grazing', () => {
    expect(microfacetWaterFresnelCpu(1, 0.02)).toBeCloseTo(0.02, 12);
    expect(microfacetWaterFresnelCpu(0.5, 0.02)).toBeCloseTo(0.050625, 12);
    expect(microfacetWaterFresnelCpu(0, 0.02)).toBe(1);
  });

  it('Fresnel clamps the cosine to 0..1', () => {
    expect(microfacetWaterFresnelCpu(-0.3, 0.02)).toBe(1);
    expect(microfacetWaterFresnelCpu(1.7, 0.02)).toBeCloseTo(0.02, 12);
  });

  it('N = V = L = up, roughness 0.12: the specular is sunLight * 7.675', () => {
    const result = microfacetWaterSunSpecularCpu(options({ roughness: 0.12 }), UP, UP, UP, [1, 2, 3]);
    expectClose(result, [7.675, 15.35, 23.025], 1e-4);
  });

  it('mirror at 37 degrees, roughness 0.12: sunLight * 9.7440 (12.180 without nl)', () => {
    const [x, y] = [0.6, 0.8];
    const result = microfacetWaterSunSpecularCpu(options({ roughness: 0.12 }), UP, [x, y, 0], [-x, y, 0], [1, 1, 1]);
    expectClose(result, [9.744, 9.744, 9.744], 2e-4);
    expect(Math.abs(result[0] - 12.18)).toBeGreaterThan(1);
  });

  it('reflect: (0.6, 0.8, 0) over up gives (-0.6, 0.8, 0)', () => {
    expectClose(microfacetWaterReflectCpu(UP, [0.6, 0.8, 0]), [-0.6, 0.8, 0], 0, 1e-12);
  });

  it('horizon clamp: a reflection below the horizon is lifted to y = 0.02', () => {
    const result = microfacetWaterReflectCpu([-0.6, 0.8, 0], [0.8, 0.6, 0]);
    expectClose(result, [-0.99969, 0.02499, 0], 1e-4);
    expect(result[1]).toBeGreaterThanOrEqual(0.0199);
    expect(Math.hypot(...result)).toBeCloseTo(1, 12);
  });

  const waterInputs = {
    normal: [0.6, 0.8, 0] as Vec3,
    view: [0.96, 0.28, 0] as Vec3,
    light: light({ sunDirection: [-0.96, 0.28, 0], skyReflection: [0.2, 0.2, 0.2], skyAmbient: [0.1, 0.1, 0.1] }),
  };

  it('whole water with the default options: (0.005360, 0.009251, 0.019304)', () => {
    const water = microfacetWaterWaterCpu(options(), waterInputs.light, waterInputs.normal, waterInputs.view, 1);
    expectClose(water, [0.00536, 0.009251, 0.019304], 0, 2e-6);
  });

  it('the same with foam 0.5: (0.045180, 0.047126, 0.052152); foam 0 is the water, foam 1 is lit foam', () => {
    const { normal, view } = waterInputs;
    const at = (foam: number) => microfacetWaterColorCpu(options(), waterInputs.light, normal, view, 1, foam);
    expectClose(at(0.5), [0.04518, 0.047126, 0.052152], 0, 2e-6);
    expectClose(at(0), microfacetWaterWaterCpu(options(), waterInputs.light, normal, view, 1), 0, 1e-12);
    expectClose(at(1), [0.085, 0.085, 0.085], 0, 1e-12);
    // foam outside 0..1 is saturated
    expectClose(at(7), at(1), 0, 1e-12);
    expectClose(at(-2), at(0), 0, 1e-12);
  });

  it('with the sun on the normal (nl = 1): foam 1 is 0.85 (0.1 + 1 / pi), the water is 1.000358 in red', () => {
    const l = light({ sunDirection: UP });
    const foam = microfacetWaterColorCpu(options(), l, UP, UP, 1, 1);
    expectClose(foam, [0.355563, 0.355563, 0.355563], 0, 2e-6);
    // 0.02 * 0.2 (sky) + 198.944 * 0.25 * 0.02 (sun) + 0.98 * 0.004 * (0.1 + 1 / pi) (body); no crest.
    const water = microfacetWaterWaterCpu(options(), l, UP, UP, 1);
    expectClose(water, [1.000358, 1.005277, 1.017986], 0, 2e-6);
  });
});

describe('microfacetWaterUniform', () => {
  it('returns exactly the eight members of MicrofacetWater, pads at 0, with the defaults', () => {
    const value = microfacetWaterUniform();
    expect(Object.keys(value)).toEqual([
      'scatterColor',
      'roughness',
      'foamColor',
      'f0',
      'crestStrength',
      'crestHeight',
      '_pad0',
      '_pad1',
    ]);
    expect(value).toEqual({ ...MICROFACET_WATER_DEFAULTS, _pad0: 0, _pad1: 0 });
    expect(MICROFACET_WATER_DEFAULTS).toEqual({
      scatterColor: [0.004, 0.016, 0.047],
      roughness: 0.2,
      foamColor: [0.85, 0.85, 0.85],
      f0: 0.02,
      crestStrength: 2,
      crestHeight: 2,
    });
  });

  it('overrides some fields and returns new arrays each call', () => {
    const first = microfacetWaterUniform({ roughness: 0.5, scatterColor: [0.1, 0.2, 0.3] });
    const second = microfacetWaterUniform({ roughness: 0.5, scatterColor: [0.1, 0.2, 0.3] });
    expect(first.roughness).toBe(0.5);
    expect(first.scatterColor).toEqual([0.1, 0.2, 0.3]);
    expect(first.foamColor).toEqual([...MICROFACET_WATER_DEFAULTS.foamColor]);
    expect(first.scatterColor).not.toBe(second.scatterColor);
    expect(first.foamColor).not.toBe(MICROFACET_WATER_DEFAULTS.foamColor);
    first.foamColor[0] = 99;
    expect(MICROFACET_WATER_DEFAULTS.foamColor[0]).toBe(0.85);
  });

  it('accepts the edges of the allowed ranges', () => {
    expect(() => microfacetWaterUniform({ roughness: 0.08 })).not.toThrow();
    expect(() => microfacetWaterUniform({ roughness: 1 })).not.toThrow();
    expect(() => microfacetWaterUniform({ f0: 0 })).not.toThrow();
    expect(() => microfacetWaterUniform({ f0: 1 })).not.toThrow();
    expect(() => microfacetWaterUniform({ crestStrength: 0 })).not.toThrow();
    expect(() => microfacetWaterUniform({ scatterColor: [0, 0, 0] })).not.toThrow();
  });

  const bad: [string, Partial<Record<keyof MicrofacetWaterOptions, unknown>>, string][] = [
    ['roughness below 0.08', { roughness: 0.0799 }, 'roughness'],
    ['roughness above 1', { roughness: 1.01 }, 'roughness'],
    ['f0 below 0', { f0: -0.01 }, 'f0'],
    ['f0 above 1', { f0: 1.01 }, 'f0'],
    ['crestHeight 0', { crestHeight: 0 }, 'crestHeight'],
    ['crestHeight negative', { crestHeight: -1 }, 'crestHeight'],
    ['crestHeight that is 0 as an f32', { crestHeight: 1e-46 }, 'crestHeight'],
    ['crestStrength negative', { crestStrength: -0.1 }, 'crestStrength'],
    ['negative scatterColor channel', { scatterColor: [0.1, -0.1, 0.1] }, 'scatterColor'],
    ['negative foamColor channel', { foamColor: [0.1, 0.1, -1e-9] }, 'foamColor'],
    ['scatterColor with two numbers', { scatterColor: [0.1, 0.1] }, 'scatterColor'],
    ['foamColor with four numbers', { foamColor: [0.1, 0.1, 0.1, 0.1] }, 'foamColor'],
    ['foamColor that is a number', { foamColor: 0.5 }, 'foamColor'],
    ['scatterColor with a string', { scatterColor: [0.1, '0.2', 0.3] }, 'scatterColor'],
    ['NaN roughness', { roughness: Number.NaN }, 'roughness'],
    ['infinite crestHeight', { crestHeight: Number.POSITIVE_INFINITY }, 'crestHeight'],
    ['infinite crestStrength', { crestStrength: Number.POSITIVE_INFINITY }, 'crestStrength'],
    ['NaN f0', { f0: Number.NaN }, 'f0'],
    ['NaN colour channel', { foamColor: [0.1, Number.NaN, 0.1] }, 'foamColor'],
    ['infinite colour channel', { scatterColor: [0.1, 0.1, Number.POSITIVE_INFINITY] }, 'scatterColor'],
  ];
  for (const [name, overrides, field] of bad) {
    it(`throws a RangeError naming ${field} for ${name}`, () => {
      const call = () => microfacetWaterUniform(overrides as Partial<MicrofacetWaterOptions>);
      expect(call).toThrow(RangeError);
      expect(call).toThrow(field);
    });
  }
});

describe('shape of the maths', () => {
  it('Fresnel is monotonically decreasing in the cosine and stays in f0..1', () => {
    for (const f0 of [0, 0.02, 0.5]) {
      let previous = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 1000; i++) {
        const value = microfacetWaterFresnelCpu(i / 1000, f0);
        expect(value).toBeLessThanOrEqual(previous);
        expect(value).toBeGreaterThanOrEqual(f0 - 1e-15);
        expect(value).toBeLessThanOrEqual(1 + 1e-15);
        previous = value;
      }
    }
  });

  /**
   * D(nh) read back from the specular. With V = L = H the half vector is V, so vh = 1 (F = f0),
   * nv = nl = nh = c and the specular is D * 0.25 * f0 / sqrt(c^2 (1 - a^2) + a^2). With `f0 = 1`
   * and `sunLight = 1`, D = specular * 4 * sqrt(c^2 (1 - a^2) + a^2).
   */
  function distribution(nh: number, roughness: number): number {
    const a2 = roughness ** 4;
    const direction: Vec3 = [Math.sqrt(1 - nh * nh), nh, 0];
    const specular = microfacetWaterSunSpecularCpu(options({ roughness, f0: 1 }), UP, direction, direction, [1, 1, 1])[0];
    return specular * 4 * Math.sqrt(nh * nh * (1 - a2) + a2);
  }

  for (const roughness of [0.12, 0.5]) {
    it(`the GGX distribution integrates to 1 over the hemisphere weighted by nh (roughness ${roughness})`, () => {
      // Integral of D(cos t) cos t over the hemisphere = 2 pi * integral of D cos t sin t dt, midpoint rule.
      const steps = 200_000;
      const dt = Math.PI / 2 / steps;
      let sum = 0;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) * dt;
        const c = Math.cos(t);
        sum += distribution(c, roughness) * c * Math.sin(t) * dt;
      }
      expect(Math.abs(2 * Math.PI * sum - 1)).toBeLessThan(0.01);
    });
  }

  it('the distribution read back from the specular is the GGX formula', () => {
    // D(1) = 1 / (pi a^2), the worked value 1535.1 at roughness 0.12.
    expect(distribution(1, 0.12)).toBeCloseTo(1535.06, 1);
  });
});

describe('degenerate inputs stay finite', () => {
  const cases: [string, { normal: Vec3; view: Vec3; sunDirection: Vec3; sunLight: Vec3 }][] = [
    ['V = -L', { normal: UP, view: [0, 0.2, 0.9798], sunDirection: [0, -0.2, -0.9798], sunLight: [1, 1, 1] }],
    ['V = -L exactly', { normal: UP, view: [0.6, 0.8, 0], sunDirection: [-0.6, -0.8, 0], sunLight: [1, 1, 1] }],
    // dot(N, V) = -0.352, and dot(N, L) = 0.8 so the specular is computed, not zeroed.
    ['dot(N, V) < 0', { normal: [0.6, 0.8, 0], view: [-0.96, 0.28, 0], sunDirection: [0, 1, 0], sunLight: [1, 1, 1] }],
    ['sunDirection.y < 0', { normal: UP, view: [0.6, 0.8, 0], sunDirection: [0, -1, 0], sunLight: [1, 1, 1] }],
    ['sunLight = 0', { normal: UP, view: [0.6, 0.8, 0], sunDirection: [-0.6, 0.8, 0], sunLight: [0, 0, 0] }],
    ['V = L = N', { normal: UP, view: UP, sunDirection: UP, sunLight: [1, 1, 1] }],
  ];
  for (const [name, c] of cases) {
    it(`${name}: microfacetWaterSunSpecularCpu and microfacetWaterColorCpu are finite`, () => {
      const l: MicrofacetWaterLight = {
        sunDirection: c.sunDirection,
        sunLight: c.sunLight,
        skyReflection: [0.2, 0.2, 0.2],
        skyAmbient: [0.1, 0.1, 0.1],
      };
      for (const roughness of [0.08, 0.2, 1]) {
        const o = options({ roughness });
        const specular = microfacetWaterSunSpecularCpu(o, c.normal, c.view, c.sunDirection, c.sunLight);
        const colour = microfacetWaterColorCpu(o, l, c.normal, c.view, 2, 0.3);
        for (const value of [...specular, ...colour]) expect(Number.isFinite(value)).toBe(true);
      }
    });
  }

  it('the specular is exactly [0, 0, 0] when the sun is below the surface or V = -L', () => {
    expect(microfacetWaterSunSpecularCpu(options(), UP, [0.6, 0.8, 0], [0, -1, 0], [1, 1, 1])).toEqual([0, 0, 0]);
    expect(microfacetWaterSunSpecularCpu(options(), UP, [0.6, 0.8, 0], [0, 0, 1], [1, 1, 1])).toEqual([0, 0, 0]);
    expect(microfacetWaterSunSpecularCpu(options(), UP, [0.6, 0.8, 0], [-0.6, -0.8, 0], [1, 1, 1])).toEqual([0, 0, 0]);
  });

  it('a wave seen from behind never reflects below the horizon: result.y is 0.02 up to the renormalisation', () => {
    // The lifted vector is normalize((x, 0.02, z)), so y = 0.02 / sqrt(x^2 + z^2 + 0.0004): at least
    // 0.019996 for a reflection that was only just under 0.02, and never below 0.0199.
    for (const [normal, view] of [
      [[-0.6, 0.8, 0], [0.96, 0.28, 0]], // dot(N, V) = -0.352
      [[0.8, 0.6, 0], [-0.96, 0.28, 0]], // dot(N, V) = -0.6
      [[0, 1, 0], [0, -1, 0]],
      [[0.5, 0.5, Math.SQRT1_2], [-0.6, 0.48, 0.64]],
    ] as [Vec3, Vec3][]) {
      const r = microfacetWaterReflectCpu(normal, view);
      expect(r[1]).toBeGreaterThanOrEqual(0.0199);
      expect(Math.hypot(...r)).toBeCloseTo(1, 12);
    }
    // R = (-1, 0, 0): the lowest the clamp can return, 0.02 / sqrt(1.0004) = 0.019996, just under 0.02.
    const lowest = microfacetWaterReflectCpu([0, 1, 0], [1, 0, 0]);
    expect(lowest[1]).toBeCloseTo(0.02 / Math.sqrt(1.0004), 12);
    expect(lowest[1]).toBeLessThan(0.02);
  });

  it('a wave seen from behind has F(nv) = 0.9995: the water shows the sky and none of its own colour', () => {
    const l = light({ sunLight: [0, 0, 0], skyReflection: [0.5, 0.5, 0.5], skyAmbient: [0.5, 0.5, 0.5] });
    // dot(N, V) = -0.352
    const result = microfacetWaterWaterCpu(options(), l, [-0.6, 0.8, 0], [0.96, 0.28, 0], 0);
    // F(1e-4) = 0.02 + 0.98 * (1 - 1e-4)^5; the rest is 0.0005 of the body.
    expect(result[0]).toBeGreaterThan(0.5 * 0.9995 - 1e-6);
  });
});

describe('energy and crest', () => {
  it('with sunLight = 0 and a uniform sky S, the water is at most S in every channel', () => {
    const random = randomCases(300, 7);
    for (const c of random) {
      const s = 0.1 + (c.height + 3) / 9;
      const o = { ...c.shading, scatterColor: [Math.min(c.shading.scatterColor[0] * 5, 1), 1, c.shading.scatterColor[2]] as Vec3 };
      const l: MicrofacetWaterLight = {
        sunDirection: c.light.sunDirection,
        sunLight: [0, 0, 0],
        skyReflection: [s, s, s],
        skyAmbient: [s, s, s],
      };
      const water = microfacetWaterWaterCpu(o, l, c.normal, c.view, c.height);
      for (const value of water) expect(value).toBeLessThanOrEqual(s + 1e-12);
    }
  });

  it('a dropped (1 - F) would exceed S: the bound is tight for a white body', () => {
    const l = light({ sunLight: [0, 0, 0], skyReflection: [0.4, 0.4, 0.4], skyAmbient: [0.4, 0.4, 0.4] });
    const white = options({ scatterColor: [1, 1, 1] });
    const result = microfacetWaterWaterCpu(white, l, UP, [0.6, 0.8, 0], 0);
    // F * S + (1 - F) * S = S exactly.
    expectClose(result, [0.4, 0.4, 0.4], 1e-12);
  });

  it('the crest is 0 at and below rest level', () => {
    const l = light({ sunDirection: [-0.96, 0.28, 0], sunLight: [1, 1, 1] });
    const normal: Vec3 = [0.6, 0.8, 0];
    const view: Vec3 = [0.96, 0.28, 0];
    const without = options({ crestStrength: 0 });
    for (const height of [0, -0.5, -3]) {
      expectClose(
        microfacetWaterWaterCpu(options(), l, normal, view, height),
        microfacetWaterWaterCpu(without, l, normal, view, height),
        0,
        1e-15,
      );
    }
    // and it is there above rest level
    const above = microfacetWaterWaterCpu(options(), l, normal, view, 1)[2];
    expect(above).toBeGreaterThan(microfacetWaterWaterCpu(without, l, normal, view, 1)[2] + 1e-4);
  });

  it('the crest is 0 when looking away from the sun, and grows with height up to crestHeight', () => {
    const normal: Vec3 = [0.6, 0.8, 0];
    // view and sun on the same side: dot(V, -L) < 0
    const away = light({ sunDirection: [0.96, 0.28, 0] });
    const view: Vec3 = [0.96, 0.28, 0];
    expectClose(
      microfacetWaterWaterCpu(options(), away, normal, view, 1),
      microfacetWaterWaterCpu(options({ crestStrength: 0 }), away, normal, view, 1),
      0,
      1e-15,
    );
    const toward = light({ sunDirection: [-0.96, 0.28, 0] });
    const at = (height: number) => microfacetWaterWaterCpu(options(), toward, normal, view, height)[2];
    expect(at(1)).toBeGreaterThan(at(0.5));
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(5)).toBeCloseTo(at(2), 12);
  });

  it('the crest is largest on slopes that face away from the sun', () => {
    const view: Vec3 = [0.96, 0.28, 0];
    const l = light({ sunDirection: [-0.96, 0.28, 0] });
    const crest = (normal: Vec3) =>
      microfacetWaterWaterCpu(options({ scatterColor: [1, 1, 1], f0: 0 }), l, normal, view, 1)[0] -
      microfacetWaterWaterCpu(options({ scatterColor: [1, 1, 1], f0: 0, crestStrength: 0 }), l, normal, view, 1)[0];
    // The sun is at -x; a normal tilted to +x faces away from it, one tilted to -x faces it.
    expect(crest([0.6, 0.8, 0])).toBeGreaterThan(crest([0, 1, 0]));
    expect(crest([0, 1, 0])).toBeGreaterThan(crest([-0.6, 0.8, 0]));
  });
});

describe('the MicrofacetWater uniform on the GPU', () => {
  let gpu: NodeGpu | undefined;
  let unavailable: string | undefined;

  beforeAll(async () => {
    try {
      gpu = await init();
    } catch (error) {
      unavailable = error instanceof Error ? error.message : String(error);
    }
  });

  afterAll(() => {
    gpu?.dispose();
  });

  it('the shader reads every member of microfacetWaterUniform(...) at the right offset', async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the uniform readback was skipped, not run`);
      return;
    }
    const value = microfacetWaterUniform({
      scatterColor: [0.125, 0.25, 0.375],
      roughness: 0.3125,
      foamColor: [0.5, 0.625, 0.75],
      f0: 0.0625,
      crestStrength: 1.5,
      crestHeight: 3.25,
    });
    const texels = await runProbe(gpu, randomCases(3, 1), MODE_MEMBERS, value);
    expect(Array.from(texels.subarray(0, 12))).toEqual([
      0.125, 0.25, 0.375, 0.3125,
      0.5, 0.625, 0.75, 0.0625,
      1.5, 3.25, 0, 0,
    ]);
  });
});

describe('microfacetWaterFilteredRoughnessCpu', () => {
  const filtered = microfacetWaterFilteredRoughnessCpu;

  it('gives the worked values of the contract', () => {
    expect(filtered(0.2, 0)).toBeCloseTo(0.2, 12);
    // (0.0016 + 0.02)^(1/4)
    expect(Math.abs(filtered(0.2, 0.01) - 0.38337)).toBeLessThan(5e-6);
    // (1.2016)^(1/4) = 1.047, limited to 1
    expect(filtered(0.2, 0.6)).toBe(1);
    expect(filtered(0.2, -0.01)).toBeCloseTo(0.2, 12);
    // (0.00004096 + 0.0482)^(1/4)
    expect(Math.abs(filtered(0.08, 0.0241) - 0.46866)).toBeLessThan(5e-6);
  });

  it('adds twice the variance to alpha^2 = roughness^4, below the limit of 1', () => {
    for (const roughness of [0.08, 0.2, 0.5, 0.9]) {
      for (const lostVariance of [0, 0.001, 0.01, 0.04]) {
        const wanted = roughness ** 4 + 2 * lostVariance;
        if (wanted > 1) continue;
        expect(filtered(roughness, lostVariance) ** 4, `roughness ${roughness}, variance ${lostVariance}`).toBeCloseTo(wanted, 12);
      }
    }
  });

  it('is never below roughness, grows with the variance, and is at most 1 for a roughness of 1 or less', () => {
    for (const roughness of [0.08, 0.2, 0.7, 1]) {
      let previous = roughness;
      for (const lostVariance of [-1, -0.01, 0, 1e-6, 0.001, 0.01, 0.1, 0.6, 5, 1e9]) {
        const value = filtered(roughness, lostVariance);
        expect(value).toBeGreaterThanOrEqual(roughness);
        expect(value).toBeLessThanOrEqual(1);
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
    }
  });

  it('ignores a negative variance', () => {
    for (const roughness of [0.08, 0.2, 0.9]) {
      expect(filtered(roughness, -0.5)).toBe(filtered(roughness, 0));
      expect(filtered(roughness, -1e-12)).toBe(filtered(roughness, 0));
    }
  });

  it('returns a roughness above 1 unchanged', () => {
    for (const lostVariance of [0, 0.01, 0.3, 40]) expect(filtered(1.2, lostVariance)).toBe(1.2);
  });

  it('throws nothing, whatever it is given', () => {
    for (const [roughness, lostVariance] of [[Number.NaN, 0.1], [0.2, Number.NaN], [0.2, Number.POSITIVE_INFINITY], [0, 0], [-0.2, 0.1], [Number.POSITIVE_INFINITY, 0]] as const) {
      expect(() => filtered(roughness, lostVariance)).not.toThrow();
    }
  });
});
