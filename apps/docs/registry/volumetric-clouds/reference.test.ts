/**
 * `reference.ts` against the worked values of the contract (section 6): no adapter, no shader. If this
 * file fails the CPU reference is wrong, not the item. `gpu.test.ts` compares the item with it.
 */
import { describe, expect, it } from 'vitest';

import { referenceSky, skyTransmittance } from '../sky-atmosphere/reference';
import {
  aerial,
  groundBounceTerm,
  hashCell,
  heightGradient,
  henyeyGreenstein,
  layerFor,
  lightSampleDistances,
  marchNoise,
  multiScatter,
  octavePhases,
  pcg2d,
  pcg3d,
  perlin3,
  quantise,
  range,
  rayOrigin,
  remap,
  seedOffset,
  unit,
  viewSize,
  worley3,
  type Vec3,
} from './reference';

/** The contract prints six decimals: compare within `abs` (default 1.5e-6), not in relative terms. */
const close = (got: number, want: number, abs = 1.5e-6) => expect(Math.abs(got - want)).toBeLessThan(abs);
const closeRel = (got: number, want: number, rel: number) => expect(Math.abs(got / want - 1)).toBeLessThan(rel);

describe('reference.ts: phase and multiple scattering', () => {
  it('has the Henyey-Greenstein values of the contract', () => {
    close(henyeyGreenstein(1, 0.75), 2.228169);
    close(henyeyGreenstein(1, -0.3), 0.032961);
    close(henyeyGreenstein(0.37, 0), 1 / (4 * Math.PI), 1e-12);
  });

  it('has the octave phases at c = 1 and c = 0', () => {
    const forward = [1.569607, 0.105711, 0.029828, 0.011941, 0.005423, 0.002593];
    const side = [0.031568, 0.030933, 0.018643, 0.009786, 0.004953, 0.002484];
    octavePhases(1).forEach((v, i) => close(v, forward[i]!));
    octavePhases(0).forEach((v, i) => close(v, side[i]!));
  });

  it('has multiScatter at the optical depths of the contract', () => {
    const table: [number, number, number][] = [
      [1, 0, 1.725103],
      [1, 1, 0.682919],
      [1, 10, 0.011453],
      [0, 0, 0.098367],
      [0, 1, 0.060591],
      [0, 10, 0.009013],
      [-1, 0, 0.127227],
      [-1, 1, 0.068419],
      [-1, 10, 0.008151],
    ];
    for (const [c, od, want] of table) close(multiScatter(od, octavePhases(c)), want);
  });

  it('has one step of the energy-conserving integration', () => {
    const transmittance = Math.exp(-32 * 0.5 * 0.02);
    expect(transmittance).toBeCloseTo(0.726149, 6);
    expect(0.97 * (1 - transmittance)).toBeCloseTo(0.265635, 6);
  });
});

describe('reference.ts: hashes, noise and sample distances', () => {
  it('has pcg2d and the march noise of the contract', () => {
    expect(pcg2d([0, 0])).toEqual([417608103, 90043601]);
    expect(pcg2d([1, 0])).toEqual([2647388618, 2239437279]);
    expect(pcg2d([5, 3])).toEqual([4064496451, 2922651430]);
    expect(marchNoise([0, 0])).toBeCloseTo(0.09723196, 7);
    expect(marchNoise([1, 0])).toBeCloseTo(0.61639321, 7);
    expect(marchNoise([5, 3])).toBeCloseTo(0.94633931, 7);
  });

  it('has the light sample distances of the contract and the weights that sum to 0.98', () => {
    lightSampleDistances(0.5).forEach((v, i) => expect(v).toBeCloseTo([0.01, 0.04, 0.1, 0.22, 0.46, 0.94][i]!, 9));
    lightSampleDistances(0).forEach((v, i) => expect(v).toBeCloseTo([0.005, 0.03, 0.08, 0.22, 0.46, 0.94][i]!, 9));
    let weights = 0;
    for (let i = 0; i < 6; i++) weights += (i < 3 ? 1 : 0.75) * 0.02 * 2 ** i;
    expect(weights).toBeCloseTo(0.98, 12);
    expect(32 * weights).toBeCloseTo(31.36, 12);
  });

  it('wraps the cell in the hash and the noise at its period', () => {
    expect(hashCell([-1, 0, 5], 4)).toEqual(hashCell([3, 4, 1], 4));
    expect(pcg3d([1, 2, 3])).toEqual(pcg3d([1, 2, 3]));
    expect(pcg3d([1, 2, 3])).not.toEqual(pcg3d([3, 2, 1]));
    const p: Vec3 = [0.31, 0.77, 0.12];
    expect(perlin3([p[0] * 4 + 4, p[1] * 4, p[2] * 4 - 4], 4)).toBeCloseTo(perlin3([p[0] * 4, p[1] * 4, p[2] * 4], 4), 12);
    expect(worley3([p[0] * 5 + 5, p[1] * 5, p[2] * 5], 5)).toBeCloseTo(worley3([p[0] * 5, p[1] * 5, p[2] * 5], 5), 12);
  });

  it('keeps Perlin inside about [-1, 1] and Worley inside [0, 1.2], and 0 at a lattice point', () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const v = perlin3([(i * 0.37) % 8, (i * 0.91) % 8, (i * 0.53) % 8], 8);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeGreaterThan(-1.2);
    expect(hi).toBeLessThan(1.2);
    expect(hi - lo).toBeGreaterThan(0.8);
    expect(perlin3([3, 4, 5], 8)).toBeCloseTo(0, 12);
    for (let i = 0; i < 200; i++) expect(worley3([(i * 0.37) % 5, (i * 0.91) % 5, (i * 0.53) % 5], 5)).toBeLessThan(1.2);
  });

  it('quantises like the hardware', () => {
    expect(quantise(0)).toBe(0);
    expect(quantise(1)).toBe(255);
    expect(quantise(0.5)).toBe(128);
    expect(quantise(-0.3)).toBe(0);
  });
});

describe('reference.ts: layer, density helpers and range', () => {
  it('has the height gradient values of the contract', () => {
    expect(heightGradient(0.3, 0)).toBeCloseTo(0.567994, 6);
    expect(heightGradient(0.3, 1)).toBeCloseTo(1, 12);
    expect(heightGradient(0.6, 1)).toBeCloseTo(0.817431, 6);
    expect(heightGradient(0.05, 0.5)).toBeCloseTo(0.591797, 6);
  });

  it('has the coverage term, the seed offsets, the wind and the view sizes of the contract', () => {
    expect(remap(0.6, 0.3, 0.75, 0, 1) * 0.45 * 1.2).toBeCloseTo(0.36, 12);
    const [x0, z0] = seedOffset(0);
    expect([x0, z0]).toEqual([0.31, 0.62]);
    const [x1, z1] = seedOffset(1);
    expect(x1).toBeCloseTo(0.483, 12);
    expect(z1).toBeCloseTo(0.997, 12);
    const layer = layerFor({ time: 100 });
    expect(layer.wind).toBeCloseTo(3, 6);
    expect(0.004 * layer.wind).toBeCloseTo(0.012, 6);
    expect(0.001 * layer.wind).toBeCloseTo(0.003, 6);
    expect(0.02 * layer.wind).toBeCloseTo(0.06, 6);
    expect(viewSize([1280, 720], 2)).toEqual([640, 360]);
    expect(viewSize([1366, 768], 2)).toEqual([683, 384]);
    expect(viewSize([3, 1], 2)).toEqual([2, 1]);
    expect(viewSize([1366, 768], 3)).toEqual([455, 256]);
  });

  it('maps the options to the uniform the way contract 3.1 does', () => {
    const layer = layerFor({ coverage: 0.7, detail: 0.6, type: -0.5, seed: 3, time: 10, x: 1500, z: -250 });
    expect(layer.coverage).toBeCloseTo(0.7, 6);
    expect(layer.detailStrength).toBeCloseTo(0.6, 6);
    expect(layer.curlStrength).toBeCloseTo(0.15, 6);
    expect(layer.typeBias).toBeCloseTo(-0.25, 6);
    expect(layer.seed).toBe(3);
    expect(layer.wind).toBeCloseTo(0.3, 6);
    expect(layer.offsetX).toBeCloseTo(1.5, 6);
    expect(layer.offsetZ).toBeCloseTo(-0.25, 6);
    expect(layer.groundRadius).toBe(6360);
    expect(rayOrigin([100, 0.2, 100])[1]).toBeCloseTo(6360.001, 9);
    expect(rayOrigin([0, 4, 0])).toEqual([0, 6360.004, 0]);
  });

  it('has the range of the contract from a camera at 4 m', () => {
    const layer = layerFor();
    const o = rayOrigin([0, 4, 0]);
    const at = (elevation: number) => range(layer, o, unit(elevation, 0));
    const budgetOf = (elevation: number) => 160 - 80 * Math.abs(Math.sin((elevation * Math.PI) / 180));
    let r = at(90);
    expect(r.valid).toBe(true);
    expect(r.start).toBeCloseTo(1.596, 4);
    expect(r.end).toBeCloseTo(4.196, 4);
    expect(budgetOf(90)).toBeCloseTo(80, 9);
    expect(Math.max(0.02, (r.end - r.start) / 80)).toBeCloseTo(0.0325, 6);

    r = at(10);
    expect(r.start).toBeCloseTo(9.1542, 3);
    expect(r.end).toBeCloseTo(23.9129, 3);
    expect(budgetOf(10)).toBeCloseTo(146.108, 3);
    expect((r.end - r.start) / budgetOf(10)).toBeCloseTo(0.101012, 5);

    r = at(1);
    expect(r.start).toBeCloseTo(69.624, 3);
    expect(r.end).toBeCloseTo(139.624, 3);
    expect(budgetOf(1)).toBeCloseTo(158.604, 3);
    expect((r.end - r.start) / budgetOf(1)).toBeCloseTo(0.441351, 5);

    r = at(0);
    expect(r.start).toBeCloseTo(142.491, 3);
    expect(r.end).toBeCloseTo(212.491, 3);
    expect(budgetOf(0)).toBe(160);
    expect((r.end - r.start) / 160).toBeCloseTo(0.4375, 9);
  });

  it('is empty for a ray that hits the planet, and for a camera above the layer looking away', () => {
    const layer = layerFor();
    expect(range(layer, rayOrigin([0, 4, 0]), unit(-5, 0)).valid).toBe(false);
    const above = [0, 6360 + 5, 0] as Vec3;
    expect(range(layer, above, unit(30, 0)).valid).toBe(false);
    // 1 degree down from 5 km up passes through the layer and its lowest point stays above the sea.
    expect(range(layer, above, unit(-1, 0)).valid).toBe(true);
    expect(range(layer, above, unit(-30, 0)).valid).toBe(false);
    const inside = [0, 6360 + 3, 0] as Vec3;
    const r = range(layer, inside, unit(90, 0));
    expect(r.start).toBe(0);
    expect(r.end).toBeCloseTo(1.2, 5);
  });
});

describe('reference.ts: the sky lookups, aerial perspective and ground bounce', () => {
  // Sun at the zenith, camera 4 m, default medium: the exact values of the contract (section 6).
  const sky = referenceSky({ sunDirection: [0, 1, 0], altitude: 4 });
  const o: Vec3 = [0, 6360.004, 0];

  it('has the ground bounce at the zenith sun', () => {
    const G = groundBounceTerm(sky, 6360);
    [0.04469, 0.04123, 0.03623].forEach((want, c) => closeRel(G[c]!, want, 1.5e-2));
  });

  it('has Tair, 1 - Ttot and haze for a zenith ray from 4 m with d = 2 km', () => {
    const d = 2;
    const total = skyTransmittance(sky, 6360.004, 1);
    const atCloud = skyTransmittance(sky, 6360.004 + d, 1);
    const air = [0, 1, 2].map((c) => total[c]! / atCloud[c]!);
    [0.98176, 0.96839, 0.93549].forEach((want, c) => expect(Math.abs(air[c]! - want)).toBeLessThan(2e-3));
    [0.0641, 0.1365, 0.2413].forEach((want, c) => expect(Math.abs(1 - total[c]! - want)).toBeLessThan(2e-3));
    const haze = [0, 1, 2].map((c) => (1 - air[c]!) / (1 - total[c]!));
    [0.285, 0.232, 0.267].forEach((want, c) => expect(Math.abs(haze[c]! - want)).toBeLessThan(2e-2));
    // A factor without the division by (1 - Ttot) would give about [0.018, 0.032, 0.065].
    [0.018, 0.032, 0.065].forEach((want, c) => expect(Math.abs(1 - air[c]! - want)).toBeLessThan(2e-3));
  });

  it('leaves the light of a cloud at distance 0 unchanged and gives an opaque cloud beyond the atmosphere the sky plus its dimmed light', () => {
    const lum: Vec3 = [0.3, 0.2, 0.1];
    const same = aerial(sky, lum, 0.5, o, [0, 1, 0], 0);
    same.forEach((v, c) => expect(v).toBeCloseTo(lum[c]!, 9));
    const far = aerial(sky, lum, 1, o, [0, 1, 0], 150);
    const total = skyTransmittance(sky, 6360.004, 1);
    far.forEach((v, c) => expect(v).toBeGreaterThanOrEqual(lum[c]! * total[c]! - 1e-9));
  });
});
