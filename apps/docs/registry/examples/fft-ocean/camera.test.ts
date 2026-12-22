import { expect, test } from "vitest";
import { orbitRig } from "vgpu/scene";

import { OCEAN_VIEW, oceanCamera } from "./camera";

/** The fixed cinematic view this example shipped with: eye (0, 30, 90), tilted about X only. */
function originalView(): Float32Array {
  const eye = [0, 30, 90];
  const angle = Math.atan2(30 - 5, 90 - 55) + (10 * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const view = new Float32Array(16);
  view[0] = view[15] = 1;
  view[5] = view[10] = c;
  view[6] = s;
  view[9] = -s;
  view[13] = -(c * eye[1]! - s * eye[2]!);
  view[14] = -(s * eye[1]! + c * eye[2]!);
  return view;
}

test("the default orbit rig reproduces the original cinematic view", () => {
  const view = oceanCamera([800, 600]).view;
  const expected = originalView();
  for (let i = 0; i < 16; i++) expect(view[i]).toBeCloseTo(expected[i]!, 3);
});

test("orbiting moves the eye around the focus without changing the projection", () => {
  const base = oceanCamera([800, 600]);
  const turned = oceanCamera([800, 600], orbitRig({ ...OCEAN_VIEW.rig, yaw: 0.5 }));
  expect(turned.projection).toEqual(base.projection);
  expect(turned.view).not.toEqual(base.view);
});
