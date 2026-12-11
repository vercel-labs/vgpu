import { describe, expect, it } from "vitest";
import { cameraMatrices } from "./camera";
import {
  bloomSize,
  cameraBasis,
  EARTH_TUNING,
  earthModelMatrix,
  guideAnchor,
  LATITUDE_GUIDES,
  referenceLineMask,
  orbitPosition,
  posterOrbit,
  sunDirection,
  tiltAxis,
  seasonLabel,
  SEASONS,
  subsolarLatitudeDegrees,
} from "./planet";

const EPSILON = 1e-6;
const TILT = EARTH_TUNING.sun.axialTiltDegrees;
const DEGREES = 180 / Math.PI;

function length(v: readonly [number, number, number]): number {
  return Math.hypot(v[0], v[1], v[2]);
}
function dot(
  a: readonly [number, number, number],
  b: readonly [number, number, number]
): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

describe("earth sun and tilt", () => {
  const pole = (year: number) => tiltAxis([0, 1, 0], year);
  const sun = sunDirection();
  const leanTowardSun = (year: number) => 90 - Math.acos(dot(pole(year), sun)) * DEGREES;
  // Sideways lean, positive to the sun's left as seen from Earth's orbit plane.
  const sideways: [number, number, number] = [-sun[2], 0, sun[0]];

  it("starts the sun level with the orbit and keeps it on the unit sphere all year", () => {
    for (const year of [0, 90, 135, 180, 270]) {
      const direction = sunDirection(0, year);
      expect(length(direction)).toBeCloseTo(1, 6);
      expect(direction[1]).toBeCloseTo(0, 6);
    }
  });

  it("always leans the axis by the full 23.44 degrees", () => {
    for (const year of [0, 45, 90, 180, 270, 333]) {
      expect(Math.acos(pole(year)[1]) * DEGREES).toBeCloseTo(TILT, 6);
    }
  });

  it("leans toward the sun in June, away in December, and sideways at the equinoxes", () => {
    expect(leanTowardSun(90)).toBeCloseTo(TILT, 6);
    expect(leanTowardSun(270)).toBeCloseTo(-TILT, 6);
    expect(leanTowardSun(0)).toBeCloseTo(0, 6);
    expect(leanTowardSun(180)).toBeCloseTo(0, 6);
    // Spring and fall lean the same amount, to opposite sides.
    expect(dot(pole(0), sideways)).toBeCloseTo(-dot(pole(180), sideways), 6);
    expect(Math.abs(dot(pole(0), sideways))).toBeCloseTo(Math.sin(TILT / DEGREES), 6);
    expect(Math.abs(dot(pole(90), sideways))).toBeCloseTo(0, 6);
  });

  it("keeps the axis pointing the same way in space as Earth circles the sun", () => {
    // Undo the sun's drift around the orbit: the lean direction must then be the same every day.
    const fixedDirection = (year: number) => {
      const [x, , z] = pole(year);
      const angle = Math.atan2(z, x) - year / DEGREES;
      return [Math.cos(angle), Math.sin(angle)];
    };
    const start = fixedDirection(0);
    for (const year of [30, 90, 200, 300]) {
      fixedDirection(year).forEach((value, index) => expect(value).toBeCloseTo(start[index]!, 6));
    }
  });

  it("puts the noon sun over the tropics at the solstices and over the equator at the equinoxes", () => {
    const overhead = (year: number) => Math.asin(dot(pole(year), sunDirection(0, year))) * DEGREES;
    expect(overhead(90)).toBeCloseTo(TILT, 6);
    expect(overhead(270)).toBeCloseTo(-TILT, 6);
    expect(overhead(0)).toBeCloseTo(0, 6);
    expect(overhead(180)).toBeCloseTo(0, 6);
    for (const year of [0, 40, 90, 200, 270]) {
      expect(overhead(year)).toBeCloseTo(subsolarLatitudeDegrees(year), 6);
    }
  });

  it("circles the sun around the axis at a fixed latitude, once per 360 degrees", () => {
    for (const year of [0, 90, 180, 270]) {
      for (const degrees of [0, 37, 90, 180, 274]) {
        const direction = sunDirection(degrees, year);
        expect(Math.asin(dot(pole(year), direction)) * DEGREES).toBeCloseTo(subsolarLatitudeDegrees(year), 6);
      }
      sunDirection(41, year).forEach((value, index) =>
        expect(sunDirection(41 + 360, year)[index]).toBeCloseTo(value, 6)
      );
    }
  });

  it("maps each northern season onto its place in the orbit", () => {
    expect(Object.fromEntries(SEASONS.map((season) => [season.name, season.yearDegrees]))).toEqual({
      Spring: 0,
      Summer: 90,
      Fall: 180,
      Winter: 270,
    });
    expect(SEASONS.map((season) => seasonLabel(season.yearDegrees))).toEqual([
      "March equinox",
      "June solstice",
      "September equinox",
      "December solstice",
    ]);
    expect(seasonLabel(45)).toBe("Spring");
    expect(seasonLabel(300)).toBe("Winter");
    expect(seasonLabel(360)).toBe("March equinox");
  });

  it("builds a rigid model matrix whose y column is the tilted pole", () => {
    const model = earthModelMatrix(135, 37);
    const column = (index: number) => [model[index * 4]!, model[index * 4 + 1]!, model[index * 4 + 2]!] as const;
    for (const index of [0, 1, 2]) expect(length(column(index))).toBeCloseTo(1, 6);
    expect(dot(column(0), column(1))).toBeCloseTo(0, 6);
    expect(dot(column(1), column(2))).toBeCloseTo(0, 6);
    pole(135).forEach((value, index) => expect(column(1)[index]).toBeCloseTo(value, 6));
  });

  it("spins Earth about its own tilted axis, a full turn every 360 degrees", () => {
    const column = (model: Float32Array, index: number) =>
      [model[index * 4]!, model[index * 4 + 1]!, model[index * 4 + 2]!] as const;
    for (const spin of [0, 45, 190]) {
      const model = earthModelMatrix(200, spin);
      column(model, 1).forEach((value, index) => expect(value).toBeCloseTo(pole(200)[index]!, 6));
      expect(dot(column(model, 0), pole(200))).toBeCloseTo(0, 6);
    }
    const start = earthModelMatrix(200, 20);
    earthModelMatrix(200, 380).forEach((value, index) => expect(value).toBeCloseTo(start[index]!, 6));
  });

  it("re-aims the poster camera so it still looks at the same ground point", () => {
    const { yaw, pitch, radius, yearDegrees } = EARTH_TUNING.poster;
    const original = tiltAxis(orbitPosition({ yaw, pitch, radius }), yearDegrees);
    const aimed = orbitPosition(posterOrbit());
    aimed.forEach((value, index) => expect(value).toBeCloseTo(original[index]!, 6));
  });
});

describe("earth latitude guides", () => {
  it("gives every reference line its own bit, latitudes in order and the meridian last", () => {
    const none = {
      arcticCircle: false,
      tropicOfCancer: false,
      equator: false,
      tropicOfCapricorn: false,
      antarcticCircle: false,
      primeMeridian: false,
      latitudeGrid: false,
      longitudeGrid: false,
    };
    expect(referenceLineMask(none)).toBe(0);
    expect(referenceLineMask({ ...none, arcticCircle: true })).toBe(1);
    expect(referenceLineMask({ ...none, equator: true })).toBe(4);
    expect(referenceLineMask({ ...none, antarcticCircle: true })).toBe(16);
    expect(referenceLineMask({ ...none, primeMeridian: true })).toBe(32);
    expect(referenceLineMask({ ...none, latitudeGrid: true })).toBe(64);
    expect(referenceLineMask({ ...none, longitudeGrid: true })).toBe(128);
    expect(referenceLineMask({ ...none, tropicOfCancer: true, tropicOfCapricorn: true })).toBe(10);
  });

  it("places the polar circles and tropics from the axial tilt", () => {
    expect(LATITUDE_GUIDES.map((guide) => guide.degrees)).toEqual([
      90 - TILT,
      TILT,
      0,
      -TILT,
      TILT - 90,
    ]);
  });

  it("anchors each label on its line, facing the camera, readable and inside the frame", () => {
    const size = [800, 600] as const;
    const position = [0, 0, 5] as const;
    const view = cameraMatrices({ position, target: [0, 0, 0], fov: 40, aspect: 800 / 600, near: 0.1, far: 100 });
    // An upright, unturned planet keeps the expected positions easy to read.
    const model = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const equator = guideAnchor(0, model, view.viewProjection, position, size);
    expect(equator.x).toBeCloseTo(400, 3);
    expect(equator.y).toBeCloseTo(300, 3);
    expect(Math.abs(equator.angle)).toBeLessThan(1e-6);
    expect(equator.opacity).toBe(1);
    const cancer = guideAnchor(TILT, model, view.viewProjection, position, size);
    expect(cancer.y).toBeLessThan(equator.y);
    expect(cancer.opacity).toBe(1);
    // Looking straight at the equator, the polar circles sit near the limb and fade out.
    const arctic = guideAnchor(90 - TILT, model, view.viewProjection, position, size);
    expect(arctic.opacity).toBeLessThan(1);
  });
});

describe("earth camera", () => {
  it("orbits at the requested radius and clamps the pitch away from the poles", () => {
    const position = orbitPosition({ yaw: 1.1, pitch: 0.3, radius: 8 });
    expect(length(position)).toBeCloseTo(8, 5);
    const overTheTop = orbitPosition({ yaw: 0, pitch: Math.PI, radius: 8 });
    expect(overTheTop[1]).toBeGreaterThan(0);
    expect(length(overTheTop)).toBeCloseTo(8, 5);
  });

  it("builds an orthonormal, right-handed basis pointing at the target", () => {
    const position = orbitPosition({ yaw: 0.62, pitch: 0.16, radius: 7.4 });
    const basis = cameraBasis(position, [0, 0, 0], EARTH_TUNING.camera.fov);
    for (const axis of [basis.right, basis.up, basis.forward]) {
      expect(length(axis)).toBeCloseTo(1, 6);
    }
    expect(Math.abs(dot(basis.right, basis.up))).toBeLessThan(EPSILON);
    expect(Math.abs(dot(basis.right, basis.forward))).toBeLessThan(EPSILON);
    expect(Math.abs(dot(basis.up, basis.forward))).toBeLessThan(EPSILON);
    // Forward must point from the eye toward the origin.
    const toTarget = position.map(
      (value) => -value / length(position)
    ) as unknown as [number, number, number];
    expect(dot(basis.forward, toTarget)).toBeCloseTo(1, 6);
    // Screen up must keep world up on the upper half of the frame.
    expect(basis.up[1]).toBeGreaterThan(0);
  });

  it("matches the half-angle used by the projection matrix", () => {
    const basis = cameraBasis([0, 0, 8], [0, 0, 0], 40);
    expect(basis.tanHalfFov).toBeCloseTo(Math.tan((40 * Math.PI) / 180 / 2), 9);
    // A view ray at the right edge of the frame must sit exactly fov/2 off axis.
    const edge = Math.atan(basis.tanHalfFov);
    expect((edge * 180) / Math.PI).toBeCloseTo(20, 6);
  });
});

describe("earth bloom chain", () => {
  it("keeps the aspect ratio and never exceeds the configured height", () => {
    expect(bloomSize([1280, 720])).toEqual([640, 360]);
    expect(bloomSize([1600, 900])).toEqual([640, 360]);
    // Below the cap, the bloom buffer matches the output.
    expect(bloomSize([320, 180])).toEqual([320, 180]);
  });
});
