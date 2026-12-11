import { expect, test } from "vitest";

import { DEFAULT_CONTROLS, REVEAL_SECONDS, createMotion, revealProgress, stepMotion } from "./pipeline";

test("the pose eases toward the pointer and settles on the liquid-mode tilt", () => {
  const motion = createMotion();
  stepMotion(motion, [1, -1], DEFAULT_CONTROLS, 1 / 60, 0, false);
  expect(motion.yaw).toBeGreaterThan(0);
  expect(motion.yaw).toBeLessThan(DEFAULT_CONTROLS.tilt * 0.6 * 0.15);

  for (let i = 0; i < 600; i++) stepMotion(motion, [1, -1], DEFAULT_CONTROLS, 1 / 60, 0, false);
  expect(motion.yaw).toBeCloseTo(DEFAULT_CONTROLS.tilt * 0.6, 5);
  expect(motion.lean).toBeCloseTo(-DEFAULT_CONTROLS.tilt * 0.7, 5);
  expect(motion.pointerX).toBeCloseTo(0.3, 5);
});

test("without sway a centred pointer keeps the logo at rest", () => {
  const motion = createMotion();
  for (let i = 0; i < 60; i++) stepMotion(motion, [0, 0], DEFAULT_CONTROLS, 1 / 60, i / 60, false);
  expect(motion).toEqual({ yaw: 0, lean: 0, pointerX: 0, pointerY: 0 });
});

test("sway drifts the logo when the pointer is still", () => {
  const motion = createMotion();
  for (let i = 0; i < 120; i++) stepMotion(motion, [0, 0], DEFAULT_CONTROLS, 1 / 60, 2 + i / 60, true);
  expect(Math.abs(motion.yaw)).toBeGreaterThan(0.001);
});

test("the reveal eases from flat ink to chrome over REVEAL_SECONDS", () => {
  expect(revealProgress(-1)).toBe(0);
  expect(revealProgress(0)).toBe(0);
  expect(revealProgress(REVEAL_SECONDS / 2)).toBeCloseTo(0.5, 6);
  expect(revealProgress(REVEAL_SECONDS)).toBe(1);
  expect(revealProgress(REVEAL_SECONDS * 3)).toBe(1);
});
