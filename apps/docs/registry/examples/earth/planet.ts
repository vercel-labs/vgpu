// Device-free camera, sun, and sizing math for the Earth renderer.

type Vec3 = readonly [number, number, number];

// Earth's obliquity: the tilt of its axis from the orbital plane (J2000).
const AXIAL_TILT_DEGREES = 23.44;

export const EARTH_TUNING = {
  camera: {
    fov: 40,
    near: 0.1,
    far: 200,
    minRadius: 1.25,
    maxRadius: 24,
  },
  planet: { radius: 1, widthSegments: 256, heightSegments: 128 },
  atmosphere: {
    radius: 1.02,
    widthSegments: 128,
    heightSegments: 64,
    strength: 1,
  },
  maps: { size: [2048, 1024] as const },
  // The sun circles the planet by hand; Earth's axis always leans by the full tilt.
  sun: { azimuthDegrees: 84, axialTiltDegrees: AXIAL_TILT_DEGREES },
  // Earth's own turn about its axis when its auto rotate is on.
  spin: { degreesPerSecond: 4 },
  bloom: { height: 360, radii: [1.4, 3.4] as const },
  // Near-nadir view of California at the December solstice, shared by the live opening and static renders.
  poster: {
    yaw: -0.5654,
    pitch: 0.6596,
    radius: 5.33,
    sunDegrees: 0,
    // The December solstice, a quarter turn before the March equinox.
    yearDegrees: 270,
  },
} as const;

/** Named latitude lines; each index is its bit in `referenceLineMask`, in earth.wgsl's order. */
export const LATITUDE_GUIDES = [
  { key: "arcticCircle", name: "Arctic Circle", degrees: 90 - AXIAL_TILT_DEGREES },
  { key: "tropicOfCancer", name: "Tropic of Cancer", degrees: AXIAL_TILT_DEGREES },
  { key: "equator", name: "Equator", degrees: 0 },
  { key: "tropicOfCapricorn", name: "Tropic of Capricorn", degrees: -AXIAL_TILT_DEGREES },
  { key: "antarcticCircle", name: "Antarctic Circle", degrees: AXIAL_TILT_DEGREES - 90 },
] as const;

/** The 0° longitude line through Greenwich, drawn after the latitude lines. */
export const PRIME_MERIDIAN = { key: "primeMeridian", name: "Prime Meridian" } as const;

/** Grid spacings people can pick, in degrees; the first is the default. */
export const GRID_SPACINGS = { "10°": 10, "15°": 15, "30°": 30 } as const;

/** Faint latitude and longitude lines, after the named lines in the shader's bitmask. */
export const GRID_LINES = [
  { key: "latitudeGrid", name: "Latitude grid" },
  { key: "longitudeGrid", name: "Longitude grid" },
] as const;

export type ReferenceLineKey =
  | (typeof LATITUDE_GUIDES)[number]["key"]
  | typeof PRIME_MERIDIAN.key
  | (typeof GRID_LINES)[number]["key"];

/** Packs the visible reference lines into the shader's bitmask: latitudes in list order, the meridian, then the grids. */
export function referenceLineMask(visible: Readonly<Record<ReferenceLineKey, boolean>>): number {
  let mask = 0;
  LATITUDE_GUIDES.forEach((guide, index) => {
    if (visible[guide.key]) mask |= 1 << index;
  });
  if (visible[PRIME_MERIDIAN.key]) mask |= 1 << LATITUDE_GUIDES.length;
  GRID_LINES.forEach((grid, index) => {
    if (visible[grid.key]) mask |= 1 << (LATITUDE_GUIDES.length + 1 + index);
  });
  return mask;
}

/** Orbit positions in degrees from the March equinox; the axis keeps its direction in space. */
export const SEASONS = [
  { key: "spring", name: "Spring", yearDegrees: 0 },
  { key: "summer", name: "Summer", yearDegrees: 90 },
  { key: "fall", name: "Fall", yearDegrees: 180 },
  { key: "winter", name: "Winter", yearDegrees: 270 },
] as const;

const TURNING_POINTS = [
  { yearDegrees: 0, name: "March equinox" },
  { yearDegrees: 90, name: "June solstice" },
  { yearDegrees: 180, name: "September equinox" },
  { yearDegrees: 270, name: "December solstice" },
  { yearDegrees: 360, name: "March equinox" },
] as const;

/** Slider label for a time of year: the equinox or solstice when on one, otherwise the northern season. */
export function seasonLabel(yearDegrees: number): string {
  const turningPoint = TURNING_POINTS.find((point) => Math.abs(yearDegrees - point.yearDegrees) < 0.5);
  if (turningPoint) return turningPoint.name;
  const wrapped = ((yearDegrees % 360) + 360) % 360;
  return SEASONS[Math.floor(wrapped / 90)]!.name;
}

const TO_RADIANS = Math.PI / 180;

/** Latitude where the sun stands overhead at a time of year: 0 at the equinoxes, ±23.44 at the solstices. */
export function subsolarLatitudeDegrees(yearDegrees: number): number {
  const tilt = EARTH_TUNING.sun.axialTiltDegrees * TO_RADIANS;
  return Math.asin(Math.sin(tilt) * Math.sin(yearDegrees * TO_RADIANS)) / TO_RADIANS;
}

/** World direction to the sun after circling `degrees` about Earth's axis, at a fixed latitude. */
export function sunDirection(degrees = 0, yearDegrees = 0): Vec3 {
  const angle = EARTH_TUNING.sun.azimuthDegrees * TO_RADIANS;
  const sun: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
  // A negative turn about the pole carries the sun west to east around the planet.
  return rotate(sun, tiltAxis([0, 1, 0], yearDegrees), -degrees * TO_RADIANS);
}

/** Leans an upright-Earth vector by the full axial tilt, toward the lean direction at `yearDegrees`. */
export function tiltAxis(value: Vec3, yearDegrees: number): Vec3 {
  const leanAngle = (EARTH_TUNING.sun.azimuthDegrees + yearDegrees - 90) * TO_RADIANS;
  // Turning about up × lean tips the north pole toward the lean direction.
  const axis: Vec3 = [Math.sin(leanAngle), 0, -Math.cos(leanAngle)];
  return rotate(value, axis, EARTH_TUNING.sun.axialTiltDegrees * TO_RADIANS);
}

/** Rodrigues rotation of `value` about the unit `axis` by `angle` radians. */
function rotate(value: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const along = (axis[0] * value[0] + axis[1] * value[1] + axis[2] * value[2]) * (1 - c);
  const turned = cross(axis, value);
  return [
    value[0] * c + turned[0] * s + axis[0] * along,
    value[1] * c + turned[1] * s + axis[1] * along,
    value[2] * c + turned[2] * s + axis[2] * along,
  ];
}

/** Column-major model matrix: turn Earth `spinDegrees` about its own axis, then lean that axis for the time of year. */
export function earthModelMatrix(yearDegrees: number, spinDegrees = 0): Float32Array {
  const angle = spinDegrees * TO_RADIANS;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Positive spin carries surface points toward -Z, which is eastward on this sphere.
  const x = tiltAxis([c, 0, -s], yearDegrees);
  const y = tiltAxis([0, 1, 0], yearDegrees);
  const z = tiltAxis([s, 0, c], yearDegrees);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1]);
}

/** Poster yaw, pitch and radius re-aimed through the poster's axis, so the opening view lands on California. */
export function posterOrbit(): OrbitState {
  const { yaw, pitch, radius, yearDegrees } = EARTH_TUNING.poster;
  const [x, y, z] = tiltAxis(orbitPosition({ yaw, pitch, radius }), yearDegrees);
  return { yaw: Math.atan2(x, z), pitch: Math.asin(y / radius), radius };
}

export interface OrbitState {
  readonly yaw: number;
  readonly pitch: number;
  readonly radius: number;
}

export function orbitPosition(state: OrbitState): Vec3 {
  const limit = Math.PI * 0.49;
  const pitch = Math.max(-limit, Math.min(limit, state.pitch));
  const cosPitch = Math.cos(pitch);
  return [
    state.radius * cosPitch * Math.sin(state.yaw),
    state.radius * Math.sin(pitch),
    state.radius * cosPitch * Math.cos(state.yaw),
  ];
}

// Rebuilds sky view rays without inverting the view-projection matrix.
export function cameraBasis(
  position: Vec3,
  target: Vec3,
  fovDegrees: number,
  up: Vec3 = [0, 1, 0]
) {
  const back = normalize(subtract(position, target));
  const right = normalize(cross(up, back));
  const screenUp = cross(back, right);
  return {
    right,
    up: screenUp,
    forward: negate(back),
    tanHalfFov: Math.tan(((fovDegrees * Math.PI) / 180) * 0.5),
  };
}

/** Screen placement for a reference-line label: the point on that line nearest the camera. */
export interface GuideAnchor {
  /** Position in CSS pixels from the canvas's top-left corner. */
  readonly x: number;
  readonly y: number;
  /** Screen angle of the circle there, in radians, kept upright for reading. */
  readonly angle: number;
  /** 1 when the anchor faces the camera, fading to 0 at the limb and behind it. */
  readonly opacity: number;
}

export function guideAnchor(
  latitudeDegrees: number,
  model: ArrayLike<number>,
  viewProjection: ArrayLike<number>,
  camera: Vec3,
  size: readonly [number, number]
): GuideAnchor {
  // The model is a pure rotation, so its transpose takes the camera into the planet frame.
  const column = (index: number): Vec3 => [model[index * 4]!, model[index * 4 + 1]!, model[index * 4 + 2]!];
  const [xAxis, yAxis, zAxis] = [column(0), column(1), column(2)];
  const localX = dot(xAxis, camera);
  const localZ = dot(zAxis, camera);
  const horizontal = Math.hypot(localX, localZ);
  const [eastX, eastZ] = horizontal < 1e-6 ? [1, 0] : [localX / horizontal, localZ / horizontal];
  const latitude = latitudeDegrees * TO_RADIANS;
  const toWorld = (x: number, y: number, z: number): Vec3 => [
    xAxis[0] * x + yAxis[0] * y + zAxis[0] * z,
    xAxis[1] * x + yAxis[1] * y + zAxis[1] * z,
    xAxis[2] * x + yAxis[2] * y + zAxis[2] * z,
  ];
  const ring = Math.cos(latitude);
  const point = toWorld(ring * eastX, Math.sin(latitude), ring * eastZ);
  // A small step along the circle gives its on-screen direction.
  const step = 0.02;
  const ahead = toWorld(ring * (eastX - eastZ * step), Math.sin(latitude), ring * (eastZ + eastX * step));
  return placeLabel(point, ahead, viewProjection, camera, size);
}

/** Label placement on the prime meridian, the 0° longitude half-circle on the planet's +X side. */
export function meridianAnchor(
  model: ArrayLike<number>,
  viewProjection: ArrayLike<number>,
  camera: Vec3,
  size: readonly [number, number]
): GuideAnchor {
  const column = (index: number): Vec3 => [model[index * 4]!, model[index * 4 + 1]!, model[index * 4 + 2]!];
  const [xAxis, yAxis] = [column(0), column(1)];
  // Latitude on the meridian nearest the camera, kept off the poles where the line ends.
  const limit = 75 * TO_RADIANS;
  const nearest = Math.atan2(dot(yAxis, camera), Math.max(0, dot(xAxis, camera)));
  const latitude = Math.max(-limit, Math.min(limit, nearest));
  const toWorld = (angle: number): Vec3 => [
    xAxis[0] * Math.cos(angle) + yAxis[0] * Math.sin(angle),
    xAxis[1] * Math.cos(angle) + yAxis[1] * Math.sin(angle),
    xAxis[2] * Math.cos(angle) + yAxis[2] * Math.sin(angle),
  ];
  return placeLabel(toWorld(latitude), toWorld(latitude + 0.02), viewProjection, camera, size);
}

function placeLabel(
  point: Vec3,
  ahead: Vec3,
  viewProjection: ArrayLike<number>,
  camera: Vec3,
  size: readonly [number, number]
): GuideAnchor {
  const [x, y] = project(point, viewProjection, size);
  const [aheadX, aheadY] = project(ahead, viewProjection, size);
  let angle = Math.atan2(aheadY - y, aheadX - x);
  if (angle > Math.PI / 2) angle -= Math.PI;
  if (angle < -Math.PI / 2) angle += Math.PI;
  const facing = dot(point, normalize(subtract(camera, point)));
  const opacity = Math.max(0, Math.min(1, (facing - 0.4) / 0.25));
  return { x, y, angle, opacity };
}

function project(
  point: Vec3,
  viewProjection: ArrayLike<number>,
  size: readonly [number, number]
): [number, number] {
  const m = viewProjection;
  const clipX = m[0]! * point[0] + m[4]! * point[1] + m[8]! * point[2] + m[12]!;
  const clipY = m[1]! * point[0] + m[5]! * point[1] + m[9]! * point[2] + m[13]!;
  const clipW = m[3]! * point[0] + m[7]! * point[1] + m[11]! * point[2] + m[15]!;
  const w = Math.abs(clipW) < 1e-6 ? 1e-6 : clipW;
  return [(clipX / w * 0.5 + 0.5) * size[0], (0.5 - (clipY / w) * 0.5) * size[1]];
}

export function bloomSize(size: readonly [number, number]): [number, number] {
  const height = Math.max(1, Math.min(EARTH_TUNING.bloom.height, size[1]));
  return [Math.max(1, Math.round((height * size[0]) / size[1])), height];
}

export function normalizeSize(
  size: readonly [number, number]
): [number, number] {
  return [Math.max(1, Math.floor(size[0])), Math.max(1, Math.floor(size[1]))];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function negate(a: Vec3): Vec3 {
  return [-a[0], -a[1], -a[2]];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function normalize(a: Vec3): Vec3 {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}
