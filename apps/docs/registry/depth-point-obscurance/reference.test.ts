import { expect, it } from 'vitest';
import {
  depthPointObscuranceCpu,
  depthPointObscuranceFilterCpu,
  depthPointObscurancePhaseCpu,
  depthPointObscurancePositionCpu,
  depthPointObscuranceRawCpu,
  depthPointObscuranceTapCpu,
  depthPointObscuranceTermCpu,
  depthPointObscuranceUniform,
} from './reference';

it('reconstructs the centre, weighs one point by hand and leaves planes and sky open', () => {
  expect(depthPointObscurancePositionCpu([1, 1], [3, 3], 2, 3)).toEqual([0, 0, -2]);
  // |v| = 0.5, cosine 0.8, window (15 / 8) (1 - 0.25)^2.
  expect(depthPointObscuranceTermCpu([0.3, 0.4, 0], [0, 1, 0], 2, 1, 0)).toBeCloseTo(0.84375, 12);
  expect(depthPointObscuranceTermCpu([0.3, 0.4, 0], [0, 1, 0], 2, 1, 0.1)).toBeCloseTo(0.421875, 12);
  expect(depthPointObscuranceTermCpu([0.3, -0.4, 0], [0, 1, 0], 2, 1, 0)).toBe(0);
  expect(depthPointObscuranceTermCpu([0.6, 0.8, 0], [0, 1, 0], 2, 1, 0)).toBe(0);
  expect(depthPointObscuranceTermCpu([0, 0, 0], [0, 1, 0], 2, 1, 0)).toBe(0);
  for (const d of [0, 2]) expect([...depthPointObscuranceCpu(Array(81).fill(d), [9, 9])]).toEqual(Array(81).fill(1));
});

it('rejects settings a shader cannot use and one projection convention at a time', () => {
  for (const [key, v] of Object.entries({ strength: -1, bias: NaN, radius: 0, edge: Infinity, fovY: Math.PI, contrast: 0, taps: 0 }))
    expect(() => depthPointObscuranceUniform([3, 3], { [key]: v })).toThrow(key);
  expect(depthPointObscuranceUniform([64, 32], { focal: 80 }).focal).toBe(80);
  expect(depthPointObscuranceUniform([64, 32]).focal).toBeCloseTo(16 / Math.tan(Math.PI / 6), 12);
  expect(() => depthPointObscuranceUniform([64, 32], { focal: 80, fovY: 1 })).toThrow('focal');
  expect(() => depthPointObscuranceUniform([0, 32])).toThrow('size');
});

it('gives every 4 x 4 block sixteen turns and sixteen shifts once each, and steps tap radii evenly', () => {
  for (const [x0, y0] of [[0, 0], [5, 2], [3, 7]] as const) {
    for (const channel of [0, 1] as const) {
      const phases = new Set<number>();
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) phases.add(depthPointObscurancePhaseCpu([x0 + x, y0 + y])[channel]);
      expect([...phases].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => (i + 0.5) / 16));
    }
  }
  expect(depthPointObscurancePhaseCpu([1, 0])).toEqual([8.5 / 16, 11.5 / 16]);
  for (const taps of [12, 32]) {
    const radii = Array.from({ length: taps }, (_, i) => Math.hypot(...depthPointObscuranceTapCpu(i, taps, [0.3, 0.25])));
    radii.forEach((r, i) => expect(r).toBeCloseTo((i + 0.25) / taps, 12));
  }
  for (const taps of [1.5, 65]) expect(() => depthPointObscuranceUniform([3, 3], { taps })).toThrow('taps');
  expect(depthPointObscuranceUniform([3, 3]).taps).toBe(12);
  const [x, y] = depthPointObscuranceTapCpu(0, 12, [0.25, 0.5]);
  expect(x).toBeCloseTo(0, 12);
  expect(y).toBeCloseTo(1 / 24, 12);
});

it('filters a pattern that repeats every four pixels to its mean where depth is smooth', () => {
  const size = [16, 16] as const;
  const pattern = Float64Array.from({ length: 256 }, (_, i) => ((i % 4) * 7 + (Math.floor(i / 16) % 4) * 13) % 16 / 16);
  const depth = new Float64Array(256).fill(2);
  const once = depthPointObscuranceFilterCpu(pattern, depth, size, 0.1, 1, 0);
  const twice = depthPointObscuranceFilterCpu(once, depth, size, 0.1, 0, 1);
  const mean = pattern.reduce((a, b) => a + b, 0) / 256;
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) expect(twice[y * 16 + x]).toBeCloseTo(mean, 12);
  // A depth step of more than `edge` keeps the two sides apart.
  const split = Float64Array.from({ length: 256 }, (_, i) => (i % 16 < 8 ? 2 : 3));
  const sides = Float64Array.from({ length: 256 }, (_, i) => (i % 16 < 8 ? 0.25 : 0.75));
  const kept = depthPointObscuranceFilterCpu(sides, split, size, 0.1, 1, 0);
  expect([...kept]).toEqual([...sides]);
});

it('darkens the foot of a step and not the open floor', () => {
  // A floor seen from above with a raised block on the left: depth 2 on the floor, 1.8 on the block.
  const size = [48, 32] as const;
  const depth = Float64Array.from({ length: 48 * 32 }, (_, i) => (i % 48 < 20 ? 1.8 : 2));
  const raw = depthPointObscuranceRawCpu(depth, size, { radius: 0.4, focal: 40, bias: 0 });
  const filtered = depthPointObscuranceCpu(depth, size, { radius: 0.4, focal: 40, bias: 0 });
  const row = 16 * 48;
  expect(filtered[row + 21]).toBeLessThan(0.95);
  expect(filtered[row + 21]).toBeLessThan(filtered[row + 26]!);
  expect(filtered[row + 40]).toBe(1);
  expect(filtered[row + 10]).toBe(1);
  expect(Math.min(...raw)).toBeGreaterThanOrEqual(0);
});
