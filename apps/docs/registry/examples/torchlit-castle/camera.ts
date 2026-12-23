import type { Vec3 } from './bodies';

/** Where the camera looks from: radians around the castle and above it, and metres from what it looks at. */
export interface CastleView { readonly yaw: number; readonly pitch: number; readonly distance: number; readonly target: Vec3 }
export const CASTLE_VIEW: CastleView = { yaw: 0.42, pitch: 0.165, distance: 88, target: [0, 12.4, 0] };

const TAN = Math.tan((31 / 360) * Math.PI); // half of 31 degrees, top to bottom
const NEAR = 0.1;
/** In a tall window the castle still has to fit across. */
const FIT = 1.04;

export type CastleCamera = ReturnType<typeof castleCamera>;
/** The matrix is column-major and has no far plane: depth is NEAR / distance, so 1 is near and 0 is infinity. */
export function castleCamera({ yaw, pitch, distance, target }: CastleView, aspect: number) {
  const tan = TAN * Math.max(1, FIT / aspect), c = Math.cos(pitch);
  const forward: Vec3 = [-Math.sin(yaw) * c, -Math.sin(pitch), -Math.cos(yaw) * c], right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up: Vec3 = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const eye: Vec3 = [target[0] - forward[0] * distance, Math.max(target[1] - forward[1] * distance, 0.6), target[2] - forward[2] * distance];
  const away = (a: Vec3) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), times = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
  const rows = [[...times(right, 1 / (tan * aspect)), away(right) / (tan * aspect)], [...times(up, 1 / tan), away(up) / tan], [0, 0, 0, NEAR], [...forward, away(forward)]];
  return {
    matrix: [0, 1, 2, 3].flatMap((column) => rows.map((row) => row[column]!)), eye, forward, tan, near: NEAR,
    /** As long as the tangents of the half angles, so the corners of the picture are forward ± right ± up. */
    right: times(right, tan * aspect), up: times(up, tan),
  };
}
/** The direction through a point of the picture, x and y from -1 to 1. */
export function castleRay({ forward, right, up }: CastleCamera, x: number, y: number): Vec3 {
  const d = forward.map((f, k) => f + x * right[k]! + y * up[k]!), l = Math.hypot(...d);
  return d.map((v) => v / l) as unknown as Vec3;
}
