/**
 * The CPU reference against the contract (issue 518 with its review applied) and the physics it
 * states: worked values by hand, Beer-Lambert, convergence of the volume's march against 1024 steps,
 * the ground cut, monotonicity, colour, forward scattering, night, linearity, and the read under the
 * first slice. Also the validation of the TypeScript helpers. No GPU.
 */
import { describe, expect, it } from 'vitest';

import { referenceSky, type Vec3 } from '../sky-view-lut/reference';
import { aerialPerspectiveVolumeValue } from './aerial-perspective-volume';
import { airColumn, airEnd, airIntegral, rayOf, sampleColumn, sliceDistance } from './reference';

const deg = (d: number) => (d * Math.PI) / 180;
/** A direction (e, a): (cos e cos a, sin e, cos e sin a), e up from the horizon, a from +x towards +z. */
const dir = (e: number, a: number): Vec3 => [Math.cos(deg(e)) * Math.cos(deg(a)), Math.sin(deg(e)), Math.cos(deg(e)) * Math.sin(deg(a))];
const luminance = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function expectClose(actual: readonly number[], expected: readonly number[], relative: number, absolute = 0): void {
  expected.forEach((value, i) => {
    expect(Math.abs(actual[i]! - value), `component ${i}: ${actual[i]} against ${value}`).toBeLessThanOrEqual(relative * Math.abs(value) + absolute);
  });
}

const sky10 = referenceSky({ sunDirection: dir(10, 40), altitude: 2 });

describe('worked values of the contract', () => {
  it('slice 0 (15.625 m) towards the sun at 10 degrees: inscatter = S dt (1 - k dt / 2)', () => {
    // From the contract's step 0 (issue 518, W2, reviewed): S = [0.00607024, 0.00447686, 0.00315715],
    // k = [0.01418284, 0.02193694, 0.04147414] per km; dt = 0.015625 km.
    const column = airColumn(sky10, dir(0, 40), 64_000, 32);
    const S = [0.00607024, 0.00447686, 0.00315715];
    const k = [0.01418284, 0.02193694, 0.04147414];
    const dt = 0.015625;
    expectClose(column[0]!.inscatter, S.map((s, c) => s * dt * (1 - (k[c]! * dt) / 2)), 5e-4);
    expectClose(column[0]!.transmittance, k.map((x) => Math.exp(-x * dt)), 1e-6);
  });

  it('slice 7 (3515.625 m) horizontal: Beer-Lambert at the observer\'s height within 4e-5', () => {
    // observerHeight is the f32 6360.001953125 (1.953 m); extinction there [0.0141828, 0.0219369, 0.0414741] per km.
    expect(sky10.observerHeight).toBe(6360.001953125);
    const t = airColumn(sky10, dir(0, 220), 64_000, 32)[7]!.transmittance;
    expectClose(t, [0.0141828, 0.0219369, 0.0414741].map((k) => Math.exp(-k * 3.515625)), 4e-5);
  });

  it('the ground cut: from 4 m (f32 3.906 m), -0.5 degrees meets the ground 0.44945 km out', () => {
    const sky4 = referenceSky({ sunDirection: dir(10, 40), altitude: 4 });
    expect(airEnd(sky4, dir(-0.5, 130))).toBeCloseTo(0.44945, 4);
    const column = airColumn(sky4, dir(-0.5, 130), 64_000, 32);
    // Slices beyond 0.449 km all hold the same value.
    const beyond = column.filter((_, k) => sliceDistance(64_000, k, 32) > 460);
    for (const slice of beyond) expect(slice).toEqual(beyond[0]);
  });
});

describe('convergence of the volume against 1024 midpoint steps', () => {
  it('stays within 1% (inscatter) and 1e-3 (transmittance) for cameras at 2 m and 1500 m, suns 60 to -3 degrees', () => {
    let worstL = 0;
    let worstT = 0;
    for (const altitude of [2, 1500]) {
      for (const sun of [60, 10, 2, 0.5, -3]) {
        const sky = referenceSky({ sunDirection: dir(sun, 40), altitude });
        for (const [e, a] of [[0, 40], [0, 220], [-0.5, 130], [5, 40], [-3, 100], [20, 220]] as const) {
          const column = airColumn(sky, dir(e, a), 64_000, 32);
          for (const k of [3, 15, 31]) {
            const reference = airIntegral(sky, dir(e, a), sliceDistance(64_000, k, 32), 1024);
            for (let c = 0; c < 3; c++) {
              worstL = Math.max(worstL, Math.abs(column[k]!.inscatter[c]! - reference.inscatter[c]!) / Math.max(reference.inscatter[c]!, 1e-9));
              worstT = Math.max(worstT, Math.abs(column[k]!.transmittance[c]! - reference.transmittance[c]!) / reference.transmittance[c]!);
            }
          }
        }
      }
    }
    console.info(`[aerial-perspective-volume reference] volume against 1024 steps: worst inscatter ${worstL.toExponential(2)}, worst transmittance ${worstT.toExponential(2)}`);
    expect(worstL).toBeLessThan(1e-2);
    expect(worstT).toBeLessThan(1e-3);
  });
});

describe('physics', () => {
  const column = airColumn(sky10, dir(0, 40), 64_000, 32);

  it('no air at distance 0 or below, whatever the direction', () => {
    const nan: Vec3 = [Number.NaN, Number.NaN, Number.NaN];
    expect(airIntegral(sky10, nan, 0, 8)).toEqual({ inscatter: [0, 0, 0], transmittance: [1, 1, 1] });
    expect(airIntegral(sky10, dir(0, 40), -5, 8)).toEqual({ inscatter: [0, 0, 0], transmittance: [1, 1, 1] });
    expect(sampleColumn(column, 64_000, 0)).toEqual({ inscatter: [0, 0, 0], transmittance: [1, 1, 1] });
  });

  it('transmittance falls and inscatter rises along a ray; blue fades first from 1 km on', () => {
    for (let k = 1; k < column.length; k++) {
      for (let c = 0; c < 3; c++) {
        expect(column[k]!.transmittance[c]).toBeLessThan(column[k - 1]!.transmittance[c]!);
        expect(column[k]!.inscatter[c]).toBeGreaterThan(column[k - 1]!.inscatter[c]!);
      }
      if (sliceDistance(64_000, k, 32) >= 1000) {
        const t = column[k]!.transmittance;
        expect(t[2]).toBeLessThan(t[1]);
        expect(t[1]).toBeLessThan(t[0]);
      }
    }
  });

  it('scatters forward: towards the sun\'s azimuth the inscatter is over 4 times that away from it (10 km, sun 10 degrees)', () => {
    const toward = airIntegral(sky10, dir(0, 40), 10_000, 256).inscatter;
    const away = airIntegral(sky10, dir(0, 220), 10_000, 256).inscatter;
    expect(luminance(toward) / luminance(away)).toBeGreaterThan(4);
  });

  it('at night (sun at -18 degrees) adds almost nothing and lets the same light through', () => {
    const night = referenceSky({ sunDirection: dir(-18, 40), altitude: 2 });
    const noon = referenceSky({ sunDirection: dir(60, 40), altitude: 2 });
    const a = airIntegral(night, dir(0, 40), 20_000, 64);
    const b = airIntegral(noon, dir(0, 40), 20_000, 64);
    expect(luminance(a.inscatter)).toBeLessThan(1e-3 * luminance(b.inscatter));
    expectClose(a.transmittance, b.transmittance, 1e-12);
  });

  it('scales the inscatter with the sun\'s illuminance per channel, not the transmittance', () => {
    const tinted = referenceSky({ sunDirection: dir(10, 40), altitude: 2, sunIlluminance: [2, 1, 0.5] });
    const a = airIntegral(tinted, dir(0, 40), 10_000, 64);
    const b = airIntegral(sky10, dir(0, 40), 10_000, 64);
    expectClose(a.inscatter, [2 * b.inscatter[0], b.inscatter[1], 0.5 * b.inscatter[2]], 1e-6);
    expectClose(a.transmittance, b.transmittance, 1e-12);
  });

  it('under the first slice the read grows with the distance; beyond the last it holds', () => {
    const quarter = sampleColumn(column, 64_000, 15.625 / 4);
    expectClose(quarter.inscatter, column[0]!.inscatter.map((v) => v / 4), 1e-12);
    expectClose(quarter.transmittance, column[0]!.transmittance.map((t) => 1 - (1 - t) / 4), 1e-12);
    const far = sampleColumn(column, 64_000, 1e9);
    expectClose(far.inscatter, column[31]!.inscatter, 1e-15);
    expectClose(far.transmittance, column[31]!.transmittance, 1e-15);
  });
});

describe('the camera of a volume', () => {
  const camera = { forward: [1, -0.1, 0.2] as [number, number, number], up: [0, 1, 0] as [number, number, number], verticalFov: deg(50), aspect: 16 / 9 };

  it('builds an orthonormal basis and the ray through the centre is forward', () => {
    const v = aerialPerspectiveVolumeValue(camera);
    const d = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    expect(d(v.forward, v.right)).toBeCloseTo(0, 12);
    expect(d(v.forward, v.up)).toBeCloseTo(0, 12);
    expect(d(v.up, [0, 1, 0])).toBeGreaterThan(0);
    expectClose(rayOf(v, [0.5, 0.5]), v.forward, 1e-12, 1e-12);
    expect(v.tanHalfFov).toBeCloseTo(Math.tan(deg(25)), 12);
  });

  it('rejects bad values and names the field', () => {
    expect(() => aerialPerspectiveVolumeValue({ ...camera, up: [2, -0.2, 0.4] })).toThrow(/camera.up must not be zero or parallel/);
    expect(() => aerialPerspectiveVolumeValue({ ...camera, verticalFov: 4 })).toThrow(/camera.verticalFov must be between 0 and pi/);
    expect(() => aerialPerspectiveVolumeValue({ ...camera, aspect: 0 })).toThrow(/camera.aspect must be above 0/);
    expect(() => aerialPerspectiveVolumeValue(camera, -1)).toThrow(/maxDistance must be above 0/);
    expect(() => aerialPerspectiveVolumeValue(camera, 1000, [32, 3, 32])).toThrow(/size\[1\] must be an integer from 4 to 256/);
    expect(() => aerialPerspectiveVolumeValue({ ...camera, forward: [0, Number.NaN, 1] })).toThrow(/camera.forward\[1\] must be a finite number/);
  });
});
