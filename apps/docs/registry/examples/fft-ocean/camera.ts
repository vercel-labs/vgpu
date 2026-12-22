import { orbitRig, rigPose, viewMatrices, type OrbitRig } from "vgpu/scene";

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

  const pose = rigPose(rig, { position: new Float32Array(3), quaternion: new Float32Array(4) });
  const matrices = { view: new Float32Array(16), viewProjection: new Float32Array(16) };
  viewMatrices(pose, projection, matrices);
  return { view: matrices.view, projection };
}
