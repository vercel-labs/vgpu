/**
 * Drag, pinch, wheel and arrow-key camera input for registry pages, shared by every item whose
 * view opts in with `PageView.orbit`. The page owns the input; the view owns its camera and applies
 * the eased offsets this produces with `orbitEye` (around a pivot) or `lookDirection` (standing
 * still and turning the head). With no input the offsets are zero, so a page's first frame is
 * still exactly its card.
 *
 * It is tooling for the pages, not part of any item: nothing here ships with an item.
 */

/** Offsets from the view's authored camera. */
export interface PageOrbitView {
  /** Radians around world +Y, added to the authored heading. */
  readonly yaw: number;
  /** Radians of elevation, added to the authored elevation. */
  readonly pitch: number;
  /** Factor on the authored distance to the pivot; below 1 moves closer. Always 1 in `look` mode. */
  readonly zoom: number;
}

export const NO_ORBIT: PageOrbitView = Object.freeze({ yaw: 0, pitch: 0, zoom: 1 });

export interface PageOrbitOptions {
  /** `orbit` circles a pivot; `look` turns the view in place (skies seen from the ground). Default `orbit`. */
  readonly mode?: 'orbit' | 'look';
  /** Yaw offset range in radians. Default unbounded in `orbit` mode, ±π in `look` mode. */
  readonly yaw?: readonly [number, number];
  /** Pitch offset range in radians. Default [-0.6, 0.6]. */
  readonly pitch?: readonly [number, number];
  /** Zoom factor range. Default [0.5, 2]. Ignored in `look` mode. */
  readonly zoom?: readonly [number, number];
}

export interface PageOrbit {
  /** Advances the easing by `deltaSeconds` and returns the offsets to draw with. */
  update(deltaSeconds: number): PageOrbitView;
  dispose(): void;
}

interface OrbitElement {
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener): void;
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
  tabIndex?: number;
  readonly style?: { cursor: string };
}

/** Radians per CSS pixel of drag. */
const ROTATE_PER_PIXEL = 0.0055;
const WHEEL_ZOOM = 0.0012;
const KEY_STEP = 0.12;
/** Easing time constant, seconds: input glides to a stop instead of snapping. */
const SETTLE = 1e-4;
const TIME_CONSTANT = 0.12;

const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));

export function installPageOrbit(element: OrbitElement, options: PageOrbitOptions = {}): PageOrbit {
  const look = options.mode === 'look';
  const yawRange = options.yaw ?? (look ? [-Math.PI, Math.PI] : [-Infinity, Infinity]);
  const pitchRange = options.pitch ?? [-0.6, 0.6];
  const zoomRange = look ? [1, 1] as const : options.zoom ?? [0.5, 2];
  // Dragging moves what is under the pointer along with it. Around a pivot that turns the heading
  // against the drag; standing still, the head turns the other way. Dragging down raises the
  // elevation in both: the eye climbs over the pivot, or the view tips up as the scene comes down.
  const heading = look ? 1 : -1;
  const goal = { yaw: 0, pitch: 0, zoom: 1 };
  const current = { yaw: 0, pitch: 0, zoom: 1 };
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let disposed = false;

  const turn = (deltaYaw: number, deltaPitch: number) => {
    goal.yaw = clamp(goal.yaw + deltaYaw, yawRange);
    goal.pitch = clamp(goal.pitch + deltaPitch, pitchRange);
  };
  const scale = (factor: number) => {
    goal.zoom = clamp(goal.zoom * factor, zoomRange);
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const release = (pointerId: number) => {
    if (element.hasPointerCapture?.(pointerId) ?? true) element.releasePointerCapture?.(pointerId);
  };
  const setCursor = () => {
    if (element.style) element.style.cursor = pointers.size ? 'grabbing' : 'grab';
  };

  const pointerDown: EventListener = (event) => {
    const value = event as PointerEvent;
    if (value.pointerType === 'mouse' && value.button !== 0) return;
    pointers.set(value.pointerId, { x: value.clientX, y: value.clientY });
    element.setPointerCapture?.(value.pointerId);
    if (pointers.size === 2) pinch = spread();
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
    if (pointers.size >= 2) {
      const next = spread();
      if (pinch > 0 && next > 0) scale(pinch / next);
      pinch = next;
      return;
    }
    turn(heading * deltaX * ROTATE_PER_PIXEL, deltaY * ROTATE_PER_PIXEL);
  };
  const pointerUp: EventListener = (event) => {
    const value = event as PointerEvent;
    if (!pointers.delete(value.pointerId)) return;
    release(value.pointerId);
    pinch = pointers.size === 2 ? spread() : 0;
    setCursor();
  };
  const wheel: EventListener = (event) => {
    if (look) return;
    const value = event as WheelEvent;
    value.preventDefault();
    // Line-mode wheels (Firefox) report about 16 px per line.
    scale(Math.exp((value.deltaMode === 1 ? value.deltaY * 16 : value.deltaY) * WHEEL_ZOOM));
  };
  const keyDown: EventListener = (event) => {
    const value = event as KeyboardEvent;
    switch (value.key) {
      // In `look` mode the arrows turn the head their own way: left looks left, up looks up.
      case 'ArrowLeft': turn(KEY_STEP, 0); break;
      case 'ArrowRight': turn(-KEY_STEP, 0); break;
      case 'ArrowUp': turn(0, KEY_STEP); break;
      case 'ArrowDown': turn(0, -KEY_STEP); break;
      case '+': case '=': if (look) return; scale(Math.exp(-KEY_STEP)); break;
      case '-': case '_': if (look) return; scale(Math.exp(KEY_STEP)); break;
      default: return;
    }
    value.preventDefault();
  };

  const listeners = [
    ['pointerdown', pointerDown, undefined],
    ['pointermove', pointerMove, undefined],
    ['pointerup', pointerUp, undefined],
    ['pointercancel', pointerUp, undefined],
    ['wheel', wheel, { passive: false }],
    ['keydown', keyDown, undefined],
  ] as const;
  for (const [type, listener, listenerOptions] of listeners) element.addEventListener(type, listener, listenerOptions);
  // Focusable, so the arrow keys reach it after a click or a Tab.
  if (element.tabIndex !== undefined && element.tabIndex < 0) element.tabIndex = 0;
  setCursor();

  return {
    update(deltaSeconds) {
      const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.1)) : 0;
      const k = -Math.expm1(-dt / TIME_CONSTANT);
      current.yaw += (goal.yaw - current.yaw) * k;
      current.pitch += (goal.pitch - current.pitch) * k;
      // Zoom eases in log space, so moving in and out feel the same.
      current.zoom = Math.exp(Math.log(current.zoom) + (Math.log(goal.zoom) - Math.log(current.zoom)) * k);
      // Land exactly on the goal once the rest is invisible, so views that restart work on a new camera
      // (progressive renderers) see it stop changing.
      if (Math.abs(goal.yaw - current.yaw) < SETTLE && Math.abs(goal.pitch - current.pitch) < SETTLE && Math.abs(Math.log(goal.zoom / current.zoom)) < SETTLE) {
        current.yaw = goal.yaw;
        current.pitch = goal.pitch;
        current.zoom = goal.zoom;
      }
      return current;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const pointerId of pointers.keys()) release(pointerId);
      pointers.clear();
      for (const [type, listener] of listeners) element.removeEventListener(type, listener);
      if (element.style) element.style.cursor = '';
    },
  };
}

type Vec3 = readonly [number, number, number];

/** Highest elevation the helpers reach, radians: just short of straight up or down. */
const MAX_ELEVATION = 1.5;

/**
 * The authored `eye` turned around `pivot` by `view`: heading and elevation offset, distance scaled.
 * Elevation stays within ±1.5 rad so the view never flips over the pole.
 */
export function orbitEye(eye: Vec3, pivot: Vec3, view: PageOrbitView = NO_ORBIT): [number, number, number] {
  if (view.yaw === 0 && view.pitch === 0 && view.zoom === 1) return [eye[0], eye[1], eye[2]];
  const x = eye[0] - pivot[0];
  const y = eye[1] - pivot[1];
  const z = eye[2] - pivot[2];
  const distance = Math.hypot(x, y, z);
  const yaw = Math.atan2(x, z) + view.yaw;
  const pitch = Math.max(-MAX_ELEVATION, Math.min(MAX_ELEVATION, Math.asin(y / distance) + view.pitch));
  const r = distance * view.zoom;
  return [
    pivot[0] + r * Math.cos(pitch) * Math.sin(yaw),
    pivot[1] + r * Math.sin(pitch),
    pivot[2] + r * Math.cos(pitch) * Math.cos(yaw),
  ];
}

/** The authored view `direction` turned by `view`'s heading and elevation offsets; same length. */
export function lookDirection(direction: Vec3, view: PageOrbitView = NO_ORBIT): [number, number, number] {
  if (view.yaw === 0 && view.pitch === 0) return [direction[0], direction[1], direction[2]];
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  const yaw = Math.atan2(direction[0], direction[2]) + view.yaw;
  const pitch = Math.max(-MAX_ELEVATION, Math.min(MAX_ELEVATION, Math.asin(direction[1] / length) + view.pitch));
  return [
    length * Math.cos(pitch) * Math.sin(yaw),
    length * Math.sin(pitch),
    length * Math.cos(pitch) * Math.cos(yaw),
  ];
}
