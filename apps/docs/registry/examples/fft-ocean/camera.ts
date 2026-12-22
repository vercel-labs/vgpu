import { orbitRig, type OrbitRig } from "vgpu/scene";

import { OCEAN_TUNING } from "./tuning";

const { eye, target, pitchDegrees } = OCEAN_TUNING.camera;
/** Downward tilt of the original cinematic camera. */
const TILT = Math.atan2(eye[1] - target[1], eye[2] - target[2]) - (pitchDegrees * Math.PI) / 180;
/** Where that camera's centre ray meets the sea: the orbit pivot. */
const FOCUS_Z = eye[2] - eye[1] / Math.tan(TILT);

/**
 * The cinematic framing as an orbit rig, so dragging starts exactly from the original shot.
 *
 * The particle sheet is a finite 400-unit patch that fades from 60 to 250 units away. Yaw stays
 * within ±0.6 rad and distance under 90 so the patch's far edge always lies inside the fade.
 */
export const OCEAN_VIEW = {
  rig: { target: [0, 0, FOCUS_Z], yaw: 0, pitch: TILT, distance: eye[1] / Math.sin(TILT) },
  limits: { minPitch: 0.22, maxPitch: 1.25, minDistance: 22, maxDistance: 90 },
  yawRange: [-0.6, 0.6],
} as const;

const DEFAULT_RIG = orbitRig(OCEAN_VIEW.rig);

export function oceanCamera(size: readonly [number, number], rig: OrbitRig = DEFAULT_RIG) {
  const { fovDegrees, near, far } = OCEAN_TUNING.camera;
  const f = 1 / Math.tan((fovDegrees * Math.PI) / 360);

  const projection = new Float32Array(16);
  projection[0] = f / (size[0] / Math.max(1, size[1]));
  projection[5] = f;
  projection[10] = far / (near - far);
  projection[11] = -1;
  projection[14] = (far * near) / (near - far);

  // Look-at view from the rig: eye on the orbit sphere, looking at the pivot, world +Y up.
  const cp = Math.cos(rig.pitch);
  const back = [cp * Math.sin(rig.yaw), Math.sin(rig.pitch), cp * Math.cos(rig.yaw)];
  const pivot = [rig.target[0]! + rig.pan[0]!, rig.target[1]! + rig.pan[1]!, rig.target[2]! + rig.pan[2]!];
  const position = [0, 1, 2].map((i) => pivot[i]! + back[i]! * rig.distance);
  const flat = Math.hypot(back[0]!, back[2]!);
  const right = [back[2]! / flat, 0, -back[0]! / flat];
  const up = [
    back[1]! * right[2]!,
    back[2]! * right[0]! - back[0]! * right[2]!,
    -back[1]! * right[0]!,
  ];
  const dot = (a: number[]) => a[0]! * position[0]! + a[1]! * position[1]! + a[2]! * position[2]!;
  const view = new Float32Array([
    right[0]!, up[0]!, back[0]!, 0,
    right[1]!, up[1]!, back[1]!, 0,
    right[2]!, up[2]!, back[2]!, 0,
    -dot(right), -dot(up), -dot(back), 1,
  ]);
  return { view, projection };
}
