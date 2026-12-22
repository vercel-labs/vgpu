import { expect, test, vi } from "vitest";
import { orbitRig } from "vgpu/scene";

import { idleRig, orbitControls, rigEye, rigFocus } from "./orbit-controls";

const LIMITS = { minPitch: -1, maxPitch: 1.2, minDistance: 2, maxDistance: 20 };

function fakeElement() {
  const listeners = new Map<string, EventListener>();
  const element = {
    style: { cursor: "" },
    addEventListener: vi.fn((type: string, listener: EventListener) => listeners.set(type, listener)),
    removeEventListener: vi.fn((type: string) => listeners.delete(type)),
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  };
  return {
    element,
    listeners,
    emit(type: string, event: Record<string, unknown>) {
      listeners.get(type)?.({ preventDefault: vi.fn(), ...event } as unknown as Event);
    },
  };
}

test("drag orbits the goal and the current rig eases toward it", () => {
  const fake = fakeElement();
  const controls = orbitControls(fake.element, { yaw: 0, pitch: 0.2, distance: 6 }, { limits: LIMITS });

  fake.emit("pointerdown", { pointerId: 1, button: 0, pointerType: "mouse", clientX: 0, clientY: 0 });
  expect(fake.element.style.cursor).toBe("grabbing");
  fake.emit("pointermove", { pointerId: 1, clientX: 100, clientY: 20 });

  expect(controls.goal.yaw).toBeCloseTo(-0.55);
  expect(controls.goal.pitch).toBeCloseTo(0.31);
  expect(controls.current.yaw).toBe(0);

  controls.update(0.12);
  expect(controls.current.yaw).toBeLessThan(0);
  expect(controls.current.yaw).toBeGreaterThan(-0.55);
  for (let i = 0; i < 60; i++) controls.update(1 / 60);
  expect(controls.current.yaw).toBeCloseTo(-0.55, 3);

  fake.emit("pointerup", { pointerId: 1 });
  expect(fake.element.style.cursor).toBe("grab");
  expect(controls.dragging).toBe(false);
});

test("wheel and pinch zoom stay inside the distance limits", () => {
  const fake = fakeElement();
  const controls = orbitControls(fake.element, { distance: 6 }, { limits: LIMITS });

  fake.emit("wheel", { deltaY: 100, deltaMode: 0 });
  expect(controls.goal.distance).toBeCloseTo(6 * Math.exp(0.12));
  fake.emit("wheel", { deltaY: 10_000, deltaMode: 0 });
  expect(controls.goal.distance).toBe(20);

  fake.emit("pointerdown", { pointerId: 1, pointerType: "touch", clientX: 0, clientY: 0 });
  fake.emit("pointerdown", { pointerId: 2, pointerType: "touch", clientX: 100, clientY: 0 });
  fake.emit("pointermove", { pointerId: 2, clientX: 200, clientY: 0 });
  // Fingers twice as far apart: half the distance, and no orbit from the pinch.
  expect(controls.goal.distance).toBeCloseTo(10);
  expect(controls.goal.yaw).toBe(0);
});

test("idle spin stops on press and fades back in after the resume delay", () => {
  const fake = fakeElement();
  const controls = orbitControls(fake.element, { yaw: 0 }, { limits: LIMITS, spin: 1, resumeAfter: 1 });

  controls.update(0.1);
  expect(controls.goal.yaw).toBeCloseTo(0.1);

  fake.emit("pointerdown", { pointerId: 3, button: 0, pointerType: "mouse", clientX: 0, clientY: 0 });
  controls.update(0.1);
  expect(controls.goal.yaw).toBeCloseTo(0.1);
  fake.emit("pointerup", { pointerId: 3 });

  controls.update(0.1);
  expect(controls.goal.yaw).toBeCloseTo(0.1);
  for (let i = 0; i < 9; i++) controls.update(0.1);
  const resumed = controls.goal.yaw;
  controls.update(0.1);
  expect(controls.goal.yaw).toBeGreaterThan(resumed);
});

test("secondary mouse buttons do not orbit and dispose removes every listener once", () => {
  const fake = fakeElement();
  const controls = orbitControls(fake.element, { yaw: 0.5 }, { limits: LIMITS });

  fake.emit("pointerdown", { pointerId: 1, button: 2, pointerType: "mouse", clientX: 0, clientY: 0 });
  fake.emit("pointermove", { pointerId: 1, clientX: 50, clientY: 50 });
  expect(controls.goal.yaw).toBe(0.5);

  controls.dispose();
  controls.dispose();
  expect(fake.element.removeEventListener).toHaveBeenCalledTimes(6);
  expect(fake.listeners.size).toBe(0);
  expect(fake.element.style.cursor).toBe("");
});

test("an optional yaw range bounds drag and keys", () => {
  const fake = fakeElement();
  const controls = orbitControls(fake.element, { yaw: 0 }, { limits: LIMITS, yawRange: [-0.5, 0.5] });

  fake.emit("pointerdown", { pointerId: 1, button: 0, pointerType: "mouse", clientX: 0, clientY: 0 });
  fake.emit("pointermove", { pointerId: 1, clientX: 1000, clientY: 0 });
  expect(controls.goal.yaw).toBe(-0.5);
  fake.emit("pointerup", { pointerId: 1 });
  for (let i = 0; i < 20; i++) fake.emit("keydown", { key: "ArrowLeft" });
  expect(controls.goal.yaw).toBe(0.5);
});

test("idleRig and rigEye reproduce a circling look-at camera", () => {
  const rig = idleRig({ yaw: Math.PI / 2, pitch: 0, distance: 10 }, -1, Math.PI / 2);
  const eye = rigEye(rig);
  // Yaw 0 puts the eye on +Z, a quarter turn after starting on +X.
  expect(eye[0]).toBeCloseTo(0);
  expect(eye[1]).toBeCloseTo(0);
  expect(eye[2]).toBeCloseTo(10);
  expect(rigFocus(orbitRig({ target: [1, 2, 3], pan: [1, 0, 0] }))).toEqual([2, 2, 3]);
});
