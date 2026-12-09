// What the GPU knows about one DOM control: its kind, its box in canvas CSS
// pixels, its moulded shape and its animated state. `packSurfaces` writes the
// records the field pass reads from a storage buffer; field.wgsl declares the
// same layout and kind ids (surfaces.test.ts pins them). DOM-free: the
// thumbnail packs synthetic surfaces through the same function.

export const SURFACE_KINDS = ['panel', 'key', 'slider', 'switch', 'knob'] as const;
export type SurfaceKind = (typeof SURFACE_KINDS)[number];

export const KIND_ID: Readonly<Record<SurfaceKind, number>> = { panel: 0, key: 1, slider: 2, switch: 3, knob: 4 };

/** Storage capacity; the panel registers about twenty surfaces. */
export const MAX_SURFACES = 64;
/** Four vec4f per record: rect, shape, state, extra. */
export const SURFACE_FLOATS = 16;
export const SURFACE_BYTES = SURFACE_FLOATS * 4;

/**
 * Radius of a slider thumb in CSS px. The native range input's invisible thumb
 * has the same size (control-panel.tsx), so the painted thumb sits exactly
 * where the browser maps the value.
 */
export const THUMB_RADIUS = 14;
/** Lit dots around the knob. */
export const KNOB_LEDS = 15;

export interface Rect {
  /** Canvas CSS px, top-left origin. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SurfaceState {
  /** 0..1 pointer hover. */
  hover: number;
  /** 0..1 press depth; the spring may overshoot. */
  press: number;
  /** 0..1 slider/knob value, or the switch knob's travel. */
  value: number;
  /** 0..1 lit: a switched-on track, a selected preset key. */
  active: number;
}

export interface Surface {
  readonly kind: SurfaceKind;
  readonly rect: Rect;
  readonly state: SurfaceState;
}

interface Shape {
  /** Corner radius in CSS px; ≤ 0 means "half the shorter side" (pills, discs). */
  readonly radius: number;
  /** Height above the surface it sits on in CSS px; negative values are recesses. */
  readonly elevation: number;
  /** Width of the rounded shoulder in CSS px. */
  readonly bevel: number;
}

// Moulded proportions, CSS px.
const SHAPES: Readonly<Record<SurfaceKind, Shape>> = {
  panel: { radius: 30, elevation: 8, bevel: 22 },
  key: { radius: 16, elevation: 12, bevel: 9 },
  // The slider record is its groove; the thumb rides in `extra`.
  slider: { radius: 0, elevation: -5, bevel: 3 },
  // The switch record is its recessed track; the knob rides in `extra`.
  switch: { radius: 0, elevation: -6, bevel: 4 },
  knob: { radius: 0, elevation: 22, bevel: 10 },
};

/** Groove height of a slider in CSS px. */
export const GROOVE_HEIGHT = 12;

function extraFor(kind: SurfaceKind, rect: Rect): readonly [number, number, number, number] {
  switch (kind) {
    case 'slider':
      return [THUMB_RADIUS, 13, GROOVE_HEIGHT / 2, 0];
    case 'switch':
      return [Math.max(4, rect.height / 2 - 4), 11, 4, 0];
    case 'knob': {
      const radius = Math.min(rect.width, rect.height) / 2;
      return [radius + 22, KNOB_LEDS, 0, 0];
    }
    default:
      return [0, 0, 0, 0];
  }
}

/** Writes up to MAX_SURFACES records into `data` and returns how many it wrote. */
export function packSurfaces(data: Float32Array, surfaces: Iterable<Surface>): number {
  let count = 0;
  for (const { kind, rect, state } of surfaces) {
    if (count >= MAX_SURFACES) break;
    if (!(rect.width > 0 && rect.height > 0)) continue;
    const shape = SHAPES[kind];
    const halfW = rect.width / 2;
    const halfH = rect.height / 2;
    const radius = shape.radius > 0 ? Math.min(shape.radius, halfW, halfH) : Math.min(halfW, halfH);
    const extra = extraFor(kind, rect);
    const at = count * SURFACE_FLOATS;
    data[at] = rect.x + halfW;
    data[at + 1] = rect.y + halfH;
    data[at + 2] = halfW;
    data[at + 3] = halfH;
    data[at + 4] = KIND_ID[kind];
    data[at + 5] = radius;
    data[at + 6] = shape.elevation;
    data[at + 7] = shape.bevel;
    data[at + 8] = state.hover;
    data[at + 9] = state.press;
    data[at + 10] = state.value;
    data[at + 11] = state.active;
    data[at + 12] = extra[0];
    data[at + 13] = extra[1];
    data[at + 14] = extra[2];
    data[at + 15] = extra[3];
    count++;
  }
  return count;
}

/** Centre of a range input's thumb: the browser keeps the thumb inside the track. */
export function thumbCenter(rect: Rect, value: number, radius = THUMB_RADIUS): number {
  return rect.x + radius + value * Math.max(0, rect.width - 2 * radius);
}

export function isSurfaceKind(value: string | undefined): value is SurfaceKind {
  return (SURFACE_KINDS as readonly string[]).includes(value ?? '');
}
