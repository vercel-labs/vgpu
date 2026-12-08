/**
 * Camera for the snow globe. World space matches the Blender source: Z is up
 * and the camera looks along +Y. The projection is off-axis (a lens shift), so
 * the camera sits near snow level without tilting the glass triangle.
 */

export type Vec3 = readonly [number, number, number];

export interface CameraSource {
  readonly location: Vec3;
  readonly target: Vec3;
  readonly focal_mm: number;
  readonly shift_y: number;
}

export interface CameraState {
  /** Column-major, WebGPU clip space (depth 0..1). */
  readonly viewProjection: Float32Array<ArrayBuffer>;
  readonly position: Float32Array<ArrayBuffer>;
  readonly right: Float32Array<ArrayBuffer>;
  readonly up: Float32Array<ArrayBuffer>;
}

const SENSOR_WIDTH_MM = 36;
/** Aspect of the source camera's view, whose height just fits the glass. */
const FIT_ASPECT = 1.5;
/** Share of the source camera's view width the glass needs, margin included. */
const GLASS_WIDTH_SHARE = 0.72;
const NEAR = 0.5;
const FAR = 20;

export function createCameraState(): CameraState {
  return {
    viewProjection: new Float32Array(16),
    position: new Float32Array(3),
    right: new Float32Array(3),
    up: new Float32Array(3),
  };
}

function normalize(v: [number, number, number]): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * `offset` moves the eye sideways and vertically in world units while it keeps
 * looking at the same point, which is what makes the scene parallax against the
 * glass on pointer move.
 */
export function updateCamera(
  state: CameraState,
  source: CameraSource,
  aspect: number,
  offset: readonly [number, number],
): void {
  const eye: [number, number, number] = [
    source.location[0] + offset[0],
    source.location[1],
    source.location[2] + offset[1],
  ];
  const forward = normalize([
    source.target[0] - eye[0],
    source.target[1] - eye[1],
    source.target[2] - eye[2],
  ]);
  const right = normalize(cross(forward, [0, 0, 1]));
  const up = cross(right, forward);

  const baseHalfWidth = SENSOR_WIDTH_MM / 2 / source.focal_mm;
  // The view must cover the glass in both directions: its height on wide
  // canvases, its width on narrow ones. Whichever needs more wins, so the glass
  // is never cropped at any aspect ratio.
  const halfHeight = Math.max(
    baseHalfWidth / FIT_ASPECT,
    (baseHalfWidth * GLASS_WIDTH_SHARE) / aspect,
  );
  const halfWidth = halfHeight * aspect;
  // Blender expresses lens shift as a fraction of the sensor width.
  const shift = source.shift_y * baseHalfWidth * 2;

  const left = -halfWidth * NEAR;
  const rightEdge = halfWidth * NEAR;
  const bottom = (shift - halfHeight) * NEAR;
  const top = (shift + halfHeight) * NEAR;

  // Row-major projection P and view V, multiplied into column-major output.
  const p = [
    (2 * NEAR) / (rightEdge - left),
    0,
    (rightEdge + left) / (rightEdge - left),
    0,
    0,
    (2 * NEAR) / (top - bottom),
    (top + bottom) / (top - bottom),
    0,
    0,
    0,
    FAR / (NEAR - FAR),
    (NEAR * FAR) / (NEAR - FAR),
    0,
    0,
    -1,
    0,
  ];
  const v = [
    right[0],
    right[1],
    right[2],
    -dot(right, eye),
    up[0],
    up[1],
    up[2],
    -dot(up, eye),
    -forward[0],
    -forward[1],
    -forward[2],
    dot(forward, eye),
    0,
    0,
    0,
    1,
  ];
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += p[row * 4 + k] * v[k * 4 + column];
      }
      state.viewProjection[column * 4 + row] = sum;
    }
  }
  state.position.set(eye);
  state.right.set(right);
  state.up.set(up);
}

/** Projects a world point to UV (origin top-left), as the glass pass samples the scene. */
export function projectToUv(
  state: CameraState,
  point: Vec3,
  out: [number, number] = [0, 0],
): [number, number] {
  const m = state.viewProjection;
  const x = m[0] * point[0] + m[4] * point[1] + m[8] * point[2] + m[12];
  const y = m[1] * point[0] + m[5] * point[1] + m[9] * point[2] + m[13];
  const w = m[3] * point[0] + m[7] * point[1] + m[11] * point[2] + m[15];
  out[0] = (x / w) * 0.5 + 0.5;
  out[1] = 1 - ((y / w) * 0.5 + 0.5);
  return out;
}
