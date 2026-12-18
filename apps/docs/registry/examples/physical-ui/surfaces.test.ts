import { expect, test } from 'vitest';

import field from './field.wgsl';
import {
  KIND_ID,
  MAX_SURFACES,
  packSurfaces,
  SURFACE_FLOATS,
  SURFACE_KINDS,
  THUMB_RADIUS,
  thumbCenter,
  type Surface,
  type SurfaceKind,
} from './surfaces';

const wgsl = (field as unknown as { wgsl: string }).wgsl;

function surface(kind: SurfaceKind, x = 10, y = 20, width = 100, height = 40): Surface {
  return { kind, rect: { x, y, width, height }, state: { hover: 0.25, press: 0.5, value: 0.75, active: 1 } };
}

test('kind ids match the constants field.wgsl switches on', () => {
  for (const kind of SURFACE_KINDS) {
    // Module-level names are mangled in the prepared shader (`_vgsl_<hash>__NAME`).
    const match = wgsl.match(new RegExp(`const \\w*KIND_${kind.toUpperCase()} = (\\d+)u;`));
    expect(match, kind).not.toBeNull();
    expect(Number(match![1]), kind).toBe(KIND_ID[kind]);
  }
});

test('records are four vec4f, the stride the storage buffer is sized for', () => {
  const struct = wgsl.match(/struct \w*Surface \{([^}]*)\}/);
  expect(struct).not.toBeNull();
  const fields = [...struct![1]!.matchAll(/(\w+): vec4f/g)].map((match) => match[1]);
  expect(fields).toEqual(['rect', 'shape', 'state', 'extra']);
  expect(SURFACE_FLOATS).toBe(fields.length * 4);
});

test('packs centre, half size, shape, state and kind extras', () => {
  const data = new Float32Array(MAX_SURFACES * SURFACE_FLOATS);
  const count = packSurfaces(data, [surface('slider'), surface('knob', 0, 0, 136, 136)]);
  expect(count).toBe(2);
  expect([...data.subarray(0, 4)]).toEqual([60, 40, 50, 20]);
  // kind, corner radius (a pill: half the height), elevation (a recess), bevel
  expect([...data.subarray(4, 8)]).toEqual([KIND_ID.slider, 20, -5, 3]);
  expect([...data.subarray(8, 12)]).toEqual([0.25, 0.5, 0.75, 1]);
  expect(data[12]).toBe(THUMB_RADIUS);
  // The knob's LED ring sits outside its body.
  expect(data[SURFACE_FLOATS + 12]).toBeGreaterThan(68);
});

test('skips empty boxes and stops at capacity', () => {
  const data = new Float32Array(MAX_SURFACES * SURFACE_FLOATS);
  expect(packSurfaces(data, [surface('key', 0, 0, 0, 10), surface('key')])).toBe(1);
  const many = Array.from({ length: MAX_SURFACES + 5 }, () => surface('panel'));
  expect(packSurfaces(data, many)).toBe(MAX_SURFACES);
});

test('maps a value to the native range thumb position', () => {
  const rect = { x: 100, y: 0, width: 228, height: 40 };
  expect(thumbCenter(rect, 0)).toBe(100 + THUMB_RADIUS);
  expect(thumbCenter(rect, 1)).toBe(328 - THUMB_RADIUS);
  expect(thumbCenter(rect, 0.5)).toBe(214);
  // field.wgsl places the thumb at the same point: -travel + 2·travel·value from the centre.
  expect(wgsl).toMatch(/let travel = max\(s\.rect\.z - thumbRadius, 0\.0\);/);
  expect(wgsl).toMatch(/let thumbX = -travel \+ 2\.0 \* travel \* s\.state\.z;/);
});
