/**
 * The CPU reference and the uniform builders against the contract: worked values by hand (uniform fog
 * along a level ray has a closed form at any slicing), the phase function, height fog against its
 * closed-form optical depth, convergence of the slices against 2048 steps, the shadow test, and the
 * validation. No GPU.
 */
import { describe, expect, it } from 'vitest';

import { froxelVolumetricFogGridValue, froxelVolumetricFogMediumValue, froxelVolumetricFogShadowValue, type Vec3 } from './froxel-volumetric-fog';
import { fogColumn, fogIntegral, phase, sampleColumn, shadowAt, sliceDistance, type FogLight } from './reference';

const deg = (d: number) => (d * Math.PI) / 180;
const sun: Vec3 = [Math.cos(deg(12)), Math.sin(deg(12)), 0];
// sky-view-lut's CPU sunlight and ambient for that sun at 2 m (skySunLight, skyAmbient), rounded here.
const light: FogLight = { sunDirection: sun, sunLight: [0.73849, 0.50884, 0.27566], skyAmbient: [0.0083996, 0.013877, 0.025526], shadow: () => 1 };
const camera = { position: [0, 1.7, 0] as Vec3, forward: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, verticalFov: deg(50), aspect: 16 / 9 };
const grid = froxelVolumetricFogGridValue(camera);

function close(actual: number, expected: number, relative: number, absolute = 0) {
  expect(Math.abs(actual - expected), `${actual} against ${expected}`).toBeLessThanOrEqual(relative * Math.abs(expected) + absolute);
}

describe('worked values of the contract', () => {
  it('uniform fog, level ray, slice 31 of 64 (36.337 m): T = e^(-0.02 d) = 0.48348, red L = S (1 - T) / sigma = 0.21952', () => {
    const uniform = froxelVolumetricFogMediumValue({ baseHeight: 100, falloff: 1e6 });
    const column = fogColumn(grid, uniform, light, [1, 0, 0]);
    expect(sliceDistance(150, 31, 64)).toBeCloseTo(36.33728, 5);
    const d = sliceDistance(150, 31, 64);
    close(column[31]!.transmittance, Math.exp(-0.02 * d), 1e-12);
    // S = 0.9 * 0.02 * (0.73849 * HG(0.6, cos 12 deg) + 0.5 * 0.0083996), HG = 0.633754.
    const S = 0.9 * 0.02 * (0.73849 * 0.633754 + 0.5 * 0.0083996);
    close(column[31]!.inscatter[0], (S * (1 - Math.exp(-0.02 * d))) / 0.02, 1e-5);
  });

  it('Henyey-Greenstein: 1 / (4 pi) at g = 0, 0.795775 straight on at g = 0.6, and integrates to 1', () => {
    close(phase(0, 0.3), 1 / (4 * Math.PI), 1e-12);
    close(phase(0.6, 1), 0.64 / (4 * Math.PI * 0.064), 1e-9);
    let sum = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) sum += phase(0.6, -1 + (2 * (i + 0.5)) / n) * 2 * Math.PI * (2 / n);
    close(sum, 1, 1e-6);
  });
});

describe('height fog', () => {
  const medium = froxelVolumetricFogMediumValue({ density: 0.03, baseHeight: 2, falloff: 10 });

  it('a ray straight up from 0 m: optical depth matches the closed form 0.03 (2 + 10 (1 - e^(-(d - 2) / 10))) to 1e-3', () => {
    const up = froxelVolumetricFogGridValue({ ...camera, position: [0, 0, 0], forward: [0, 1, 0], up: [1, 0, 0] });
    const column = fogColumn(up, medium, light, [0, 1, 0]);
    for (const k of [10, 30, 63]) {
      const d = sliceDistance(150, k, 64);
      const tau = 0.03 * (Math.min(d, 2) + (d > 2 ? 10 * (1 - Math.exp(-(d - 2) / 10)) : 0));
      close(-Math.log(column[k]!.transmittance), tau, 1e-3);
    }
  });

  it('the slices stay within 1e-3 of 2048 midpoint steps for rays from -10 to +20 degrees', () => {
    for (const e of [-10, -2, 0, 5, 20]) {
      const d: Vec3 = [Math.cos(deg(e)), Math.sin(deg(e)), 0];
      const column = fogColumn(grid, medium, light, d);
      for (const k of [5, 20, 40, 63]) {
        const reference = fogIntegral(grid, medium, light, d, sliceDistance(150, k, 64), 2048);
        close(column[k]!.transmittance, reference.transmittance, 1e-3);
        for (let c = 0; c < 3; c++) close(column[k]!.inscatter[c]!, reference.inscatter[c]!, 1e-3);
      }
    }
  });

  it('a point in shadow gets only the sky\'s light; no fog at distance 0', () => {
    const shaded = { ...light, shadow: () => 0 };
    const a = fogColumn(grid, medium, shaded, [1, 0, 0])[20]!;
    const b = fogColumn(grid, medium, { ...shaded, skyAmbient: [0, 0, 0] }, [1, 0, 0])[20]!;
    expect(b.inscatter).toEqual([0, 0, 0]);
    expect(a.inscatter[2]).toBeGreaterThan(0);
    expect(sampleColumn(fogColumn(grid, medium, light, [1, 0, 0]), 150, 0)).toEqual({ inscatter: [0, 0, 0], transmittance: 1 });
  });
});

describe('the shadow test', () => {
  // An orthographic sun looking down -y over [-10, 10]^2, depth = (10 - y) / 20.
  const viewProjection = [0.1, 0, 0, 0, 0, 0, -0.05, 0, 0, -0.1, 0, 0, 0, 0, 0.5, 1];
  const map = (x: number) => (x < 4 ? 0.4 : 1); // an occluder at y = 2 over the left half (x < 0)

  it('shadows under the occluder, lights beside it and outside the map, blends at the edge', () => {
    expect(shadowAt(viewProjection, 0.002, 8, 8, map, [-5, 0, 0])).toBe(0);
    expect(shadowAt(viewProjection, 0.002, 8, 8, map, [5, 0, 0])).toBe(1);
    expect(shadowAt(viewProjection, 0.002, 8, 8, map, [-5, 5, 0])).toBe(1);
    expect(shadowAt(viewProjection, 0.002, 8, 8, map, [50, 0, 0])).toBe(1);
    expect(shadowAt(viewProjection, 0.002, 8, 8, map, [0, 0, 0])).toBe(0.5);
  });
});

describe('the camera of the grid', () => {
  it('right is forward x up, up is perpendicular and on the side of the given up', () => {
    const g = froxelVolumetricFogGridValue({ ...camera, forward: [1, -0.2, 0.3] });
    const f = g.forward;
    const expectedRight = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0];
    const length = Math.hypot(...expectedRight);
    expectedRight.forEach((v, i) => close(g.right[i]!, v / length, 1e-12, 1e-12));
    close(g.up[0] * f[0] + g.up[1] * f[1] + g.up[2] * f[2], 0, 0, 1e-12);
    expect(g.up[1]).toBeGreaterThan(0.9);
    expect(g.right[1]).toBeCloseTo(0, 12);
  });
});

describe('validation names the field and changes nothing', () => {
  it('rejects bad cameras, media and shadows', () => {
    expect(() => froxelVolumetricFogGridValue({ ...camera, up: [2, 0, 0] })).toThrow(/camera.up must not be zero or parallel/);
    expect(() => froxelVolumetricFogGridValue({ ...camera, position: [0, Number.NaN, 0] })).toThrow(/camera.position\[1\] must be a finite number/);
    expect(() => froxelVolumetricFogGridValue(camera, 150, [64, 2, 64])).toThrow(/size\[1\] must be an integer from 4 to 256/);
    expect(() => froxelVolumetricFogMediumValue({ albedo: [1, 1.2, 1] })).toThrow(/medium.albedo\[1\] must be between 0 and 1/);
    expect(() => froxelVolumetricFogMediumValue({ falloff: 0 })).toThrow(/medium.falloff must be above 0/);
    expect(() => froxelVolumetricFogMediumValue({ anisotropy: 0.99 })).toThrow(/medium.anisotropy must be between -0.95 and 0.95/);
    expect(() => froxelVolumetricFogMediumValue({ density: -1 })).toThrow(/medium.density must not be negative/);
    expect(() => froxelVolumetricFogShadowValue({ viewProjection: [1, 2, 3] })).toThrow(/shadow.viewProjection must be 16 numbers/);
  });

  it('gives a disabled shadow without options', () => {
    expect(froxelVolumetricFogShadowValue().enabled).toBe(0);
  });
});
