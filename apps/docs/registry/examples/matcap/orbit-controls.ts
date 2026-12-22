import {
  dolly,
  orbit,
  orbitRig,
  smoothRig,
  type OrbitRig,
  type OrbitRigOptions,
  type RigLimits,
} from "vgpu/scene";

/**
 * Drag to orbit, wheel or pinch to zoom, arrow keys when the canvas has focus.
 *
 * Input writes a goal rig; `update` eases an independent current rig toward it, so the camera
 * glides instead of snapping. An optional idle spin turns the goal slowly, stops the moment a
 * pointer goes down and fades back in a little after the last input.
 */
export interface OrbitControlsOptions {
  /** Pitch and distance bounds for every input. */
  readonly limits: RigLimits;
  /** Optional yaw bounds in radians, for scenes that only hold up from one side. */
  readonly yawRange?: readonly [number, number];
  /** Idle spin in radians per second around world +Y. Default 0. */
  readonly spin?: number;
  /** Seconds after the last input before the idle spin fades back in. Default 2.5. */
  readonly resumeAfter?: number;
  /** Easing time constant in seconds. Default 0.12. */
  readonly timeConstant?: number;
}

export interface OrbitControls {
  /** The eased rig to draw from. Only `update` writes it. */
  readonly current: OrbitRig;
  /** The rig input writes. */
  readonly goal: OrbitRig;
  /** A pointer is down on the element. */
  readonly dragging: boolean;
  /** Advances the idle spin and the easing; returns `current`. */
  update(deltaTime: number): OrbitRig;
  dispose(): void;
}

interface OrbitElement {
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener): void;
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
  readonly clientHeight?: number;
  readonly style?: { cursor: string };
}

/** Radians per CSS pixel of drag; a full-height drag tilts a little over 90 degrees. */
const ROTATE_PER_PIXEL = 0.0055;
const WHEEL_ZOOM = 0.0012;
const KEY_STEP = 0.12;

/** The rig `orbitControls` shows after `time` seconds with no input: the thumbnail camera. */
export function idleRig(initial: OrbitRigOptions, spin: number, time: number): OrbitRig {
  return orbitRig({ ...initial, yaw: (initial.yaw ?? 0) + spin * time });
}

/** World-space eye of a rig: the pivot plus `distance` along yaw (from +Z toward +X) and pitch. */
export function rigEye(rig: OrbitRig): [number, number, number] {
  const flat = rig.distance * Math.cos(rig.pitch);
  return [
    rig.target[0]! + rig.pan[0]! + flat * Math.sin(rig.yaw),
    rig.target[1]! + rig.pan[1]! + rig.distance * Math.sin(rig.pitch),
    rig.target[2]! + rig.pan[2]! + flat * Math.cos(rig.yaw),
  ];
}

/** The point a rig looks at. */
export function rigFocus(rig: OrbitRig): [number, number, number] {
  return [rig.target[0]! + rig.pan[0]!, rig.target[1]! + rig.pan[1]!, rig.target[2]! + rig.pan[2]!];
}

export function orbitControls(
  element: OrbitElement,
  initial: OrbitRigOptions,
  options: OrbitControlsOptions
): OrbitControls {
  const { limits, yawRange, spin = 0, resumeAfter = 2.5, timeConstant = 0.12 } = options;
  const goal = orbitRig(initial);
  const current = orbitRig(initial);
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let idle = Infinity;
  let spinWeight = 1;
  let disposed = false;

  const turn = (deltaYaw: number, deltaPitch: number) => {
    orbit(goal, deltaYaw, deltaPitch, limits);
    if (yawRange) goal.yaw = Math.min(yawRange[1], Math.max(yawRange[0], goal.yaw));
  };
  const touched = () => {
    idle = 0;
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const release = (pointerId: number) => {
    if (element.hasPointerCapture?.(pointerId) ?? true) element.releasePointerCapture?.(pointerId);
  };
  const setCursor = () => {
    if (element.style) element.style.cursor = pointers.size ? "grabbing" : "grab";
  };

  const pointerDown: EventListener = (event) => {
    const value = event as PointerEvent;
    if (value.pointerType === "mouse" && value.button !== 0) return;
    pointers.set(value.pointerId, { x: value.clientX, y: value.clientY });
    element.setPointerCapture?.(value.pointerId);
    if (pointers.size === 2) pinch = spread();
    spinWeight = 0;
    touched();
    setCursor();
  };
  const pointerMove: EventListener = (event) => {
    const value = event as PointerEvent;
    const pointer = pointers.get(value.pointerId);
    if (!pointer) return;
    const deltaX = value.clientX - pointer.x;
    const deltaY = value.clientY - pointer.y;
    pointer.x = value.clientX;
    pointer.y = value.clientY;
    touched();
    if (pointers.size >= 2) {
      const next = spread();
      if (pinch > 0 && next > 0) dolly(goal, pinch / next, limits);
      pinch = next;
      return;
    }
    turn(-deltaX * ROTATE_PER_PIXEL, deltaY * ROTATE_PER_PIXEL);
  };
  const pointerUp: EventListener = (event) => {
    const value = event as PointerEvent;
    if (!pointers.delete(value.pointerId)) return;
    release(value.pointerId);
    pinch = pointers.size === 2 ? spread() : 0;
    touched();
    setCursor();
  };
  const wheel: EventListener = (event) => {
    const value = event as WheelEvent;
    value.preventDefault();
    // Line-mode wheels (Firefox) report about 16 px per line.
    const pixels = value.deltaMode === 1 ? value.deltaY * 16 : value.deltaY;
    dolly(goal, Math.exp(pixels * WHEEL_ZOOM), limits);
    touched();
  };
  const keyDown: EventListener = (event) => {
    const value = event as KeyboardEvent;
    switch (value.key) {
      case "ArrowLeft": turn(KEY_STEP, 0); break;
      case "ArrowRight": turn(-KEY_STEP, 0); break;
      case "ArrowUp": turn(0, KEY_STEP); break;
      case "ArrowDown": turn(0, -KEY_STEP); break;
      case "+": case "=": dolly(goal, Math.exp(-KEY_STEP), limits); break;
      case "-": case "_": dolly(goal, Math.exp(KEY_STEP), limits); break;
      default: return;
    }
    value.preventDefault();
    spinWeight = 0;
    touched();
  };

  const listeners = [
    ["pointerdown", pointerDown, undefined],
    ["pointermove", pointerMove, undefined],
    ["pointerup", pointerUp, undefined],
    ["pointercancel", pointerUp, undefined],
    ["wheel", wheel, { passive: false }],
    ["keydown", keyDown, undefined],
  ] as const;
  let installed = 0;
  try {
    for (const [type, listener, listenerOptions] of listeners) {
      element.addEventListener(type, listener, listenerOptions);
      installed++;
    }
  } catch (error) {
    for (let index = installed - 1; index >= 0; index--) {
      const [type, listener] = listeners[index]!;
      element.removeEventListener(type, listener);
    }
    throw error;
  }
  setCursor();

  return {
    current,
    goal,
    get dragging() {
      return pointers.size > 0;
    },
    update(deltaTime: number): OrbitRig {
      // Clamp long stalls (a background tab) so the camera does not jump on return.
      const dt = Number.isFinite(deltaTime) ? Math.max(0, Math.min(deltaTime, 0.1)) : 0;
      if (spin !== 0) {
        if (pointers.size === 0) idle += dt;
        // Fade the spin back in over a second once the user has let go long enough.
        const resumed = pointers.size === 0 && idle >= resumeAfter;
        spinWeight = resumed ? Math.min(1, spinWeight + dt) : 0;
        const eased = spinWeight * spinWeight * (3 - 2 * spinWeight);
        goal.yaw += spin * eased * dt;
      }
      return smoothRig(current, goal, dt, { timeConstant });
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const pointerId of pointers.keys()) release(pointerId);
      pointers.clear();
      for (const [type, listener] of listeners) element.removeEventListener(type, listener);
      if (element.style) element.style.cursor = "";
    },
  };
}
