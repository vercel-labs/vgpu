/**
 * Phone motion for the holiday hero. On a phone the window can't be dragged,
 * so shaking the phone shakes the globe, and tilting it moves the camera the
 * way the pointer does on desktop.
 *
 * iOS hides motion behind a permission that can only be asked for from a tap.
 * Motion and orientation share one setting there ("Motion & Orientation
 * Access"), so asking for both in the same tap shows a single prompt. Android
 * needs no prompt, so listening starts right away.
 */

interface MotionTarget {
  /** -1 to 1 on each axis, as the pointer reports it: x right, y down. */
  setPointer(x: number, y: number): void;
  shake(x: number, z: number, strength: number): void;
}

type PermissionState = "granted" | "denied";
type AskablePermission = { requestPermission?: () => Promise<PermissionState> };

const PARAMS = {
  /** Degrees of tilt from the resting angle that reach the edge of the parallax. */
  tiltRange: 20,
  /**
   * Seconds for the resting angle to follow how the phone is held, so the
   * scene re-centers when the reader settles at a new angle.
   */
  restFollow: 2.5,
  /** Acceleration in m/s², gravity removed, that counts as a shake. */
  shakeAccel: 14,
  /** Seconds between shakes, so one jolt isn't counted on every sample. */
  shakeGap: 0.12,
  /** Stir added per shake. */
  shakeStrength: 0.3,
};

/** Rotates device axes into screen axes for the current screen orientation. */
function toScreen(x: number, y: number): [number, number] {
  const angle =
    screen.orientation?.angle ??
    (typeof window.orientation === "number" ? window.orientation : 0);
  switch (((angle % 360) + 360) % 360) {
    case 90:
      return [y, -x];
    case 180:
      return [-x, -y];
    case 270:
      return [-y, x];
    default:
      return [x, y];
  }
}

function motionPermission(): AskablePermission["requestPermission"] {
  if (typeof DeviceMotionEvent === "undefined") return undefined;
  return (DeviceMotionEvent as unknown as AskablePermission).requestPermission;
}

function orientationPermission(): AskablePermission["requestPermission"] {
  if (typeof DeviceOrientationEvent === "undefined") return undefined;
  return (DeviceOrientationEvent as unknown as AskablePermission)
    .requestPermission;
}

/** Whether this browser reports phone motion at all. */
export function supportsDeviceMotion(): boolean {
  return (
    typeof DeviceMotionEvent !== "undefined" &&
    typeof DeviceOrientationEvent !== "undefined" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/** Whether motion still needs a tap before it can be read (iOS). */
export function deviceMotionNeedsPermission(): boolean {
  return motionPermission() !== undefined;
}

/**
 * Asks for motion and orientation together. Must be called from inside a tap
 * handler, synchronously, or iOS refuses without asking.
 */
export async function requestDeviceMotion(): Promise<boolean> {
  const motion = motionPermission();
  const orientation = orientationPermission();
  // Both calls start before any await, so they share the tap.
  const asked = [
    motion ? motion.call(DeviceMotionEvent) : Promise.resolve("granted"),
    orientation
      ? orientation.call(DeviceOrientationEvent)
      : Promise.resolve("granted"),
  ];
  try {
    const results = await Promise.all(asked);
    return results.every((result) => result === "granted");
  } catch {
    return false;
  }
}

/** Feeds tilt and shakes into `target` until `signal` aborts. */
export function listenToDeviceMotion(
  target: MotionTarget,
  signal: AbortSignal,
): void {
  // Tilt, as degrees in screen axes, and the resting angle it is measured from.
  let rest: [number, number] | null = null;
  let lastTilt = 0;
  window.addEventListener(
    "deviceorientation",
    (event) => {
      if (event.beta === null || event.gamma === null) return;
      const [x, y] = toScreen(event.gamma, event.beta);
      const now = event.timeStamp / 1000;
      if (!rest) {
        rest = [x, y];
      } else {
        const delta = Math.min(Math.max(now - lastTilt, 0), 0.1);
        const follow = 1 - Math.exp(-delta / PARAMS.restFollow);
        rest[0] += (x - rest[0]) * follow;
        rest[1] += (y - rest[1]) * follow;
      }
      lastTilt = now;
      target.setPointer(
        (x - rest[0]) / PARAMS.tiltRange,
        (y - rest[1]) / PARAMS.tiltRange,
      );
    },
    { signal, passive: true },
  );

  let lastShake = -Infinity;
  window.addEventListener(
    "devicemotion",
    (event) => {
      const acceleration = event.acceleration;
      if (acceleration?.x == null || acceleration.y == null) return;
      // Device y points up the screen; screen y points down it.
      const [x, y] = toScreen(acceleration.x, -acceleration.y);
      const strength = Math.hypot(x, y);
      if (strength < PARAMS.shakeAccel) return;
      const now = event.timeStamp / 1000;
      if (now - lastShake < PARAMS.shakeGap) return;
      lastShake = now;
      // The snow is thrown the opposite way to the glass. Screen Y points down
      // and world Z up, so that sign is already flipped.
      target.shake(-x / strength, y / strength, PARAMS.shakeStrength);
    },
    { signal, passive: true },
  );
}
