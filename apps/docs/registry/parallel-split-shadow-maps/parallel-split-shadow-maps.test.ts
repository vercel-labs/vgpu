import { expect, it } from 'vitest';
import {
  parallelSplitShadowSplits as fit,
  parallelSplitShadowSelectCpu as select,
} from './parallel-split-shadow-maps';
const camera = {
  position: [0, 0, 0],
  forward: [0, 0, -1],
  up: [0, 1, 0],
  near: 1,
  far: 16,
  fovY: Math.PI / 2,
  aspect: 1.5,
} as const;
const light = { direction: [0, -1, 0], resolution: 1024 } as const;

it('uses the practical mean and rejects degenerate inputs', () => {
  expect(fit(camera, light, 2).ends).toEqual([6.25, 16]);
  expect(fit({ ...camera, far: 9 }, light, 2).ends).toEqual([4, 9]);
  expect(select(3.85, 1, [4, 9]).weight).toBeCloseTo(0.5, 12);
  expect(() => fit({ ...camera, up: camera.forward }, light, 2)).toThrow('up');
  expect(() => fit(camera, { direction: [0, 0, 0] }, 2)).toThrow('direction');
  expect(() => fit(camera, light, 5)).toThrow('count');
});

it('covers every corner of the expanded slices, and interior samples', () => {
  let samples = 0,
    peak = 0;
  for (const count of [1, 2, 3, 4])
    for (const direction of [light.direction, [1, -2, 3] as const, [0, 0, -1] as const]) {
      const position = [13.2, 3, -17] as const;
      const { ends, matrices } = fit(
        { ...camera, position },
        { direction, resolution: 73, casterPadding: 10 },
        count
      );
      matrices.forEach((m, i) => {
        const start = ends[i - 1] ?? 1;
        const lo = i ? start - 0.1 * (start - (ends[i - 2] ?? 1)) : 1;
        const hi = ends[i]!;
        for (let j = 0; j <= 10; j++)
          for (const u of [-1, -0.3, 1])
            for (const v of [-1, 0.45, 1]) {
              const d = lo + ((hi - lo) * j) / 10;
              const x = position[0] + u * 1.5 * d,
                y = position[1] + v * d,
                z = position[2] - d;
              const row = (k: number) => m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
              peak = Math.max(peak, Math.abs(row(0)), Math.abs(row(1)), Math.abs(2 * row(2) - 1));
              samples++;
            }
      });
    }
  console.info({ samples, peak });
  expect(peak).toBeLessThanOrEqual(1.000001);
});

it('moves only in integer light texels under translation across the light plane', () => {
  const a = fit(camera, light, 4);
  for (const step of [0.1, 0.75, 3.4]) {
    const b = fit({ ...camera, position: [step * a.texelSizes[0]!, 0, 0] }, light, 4);
    b.matrices.forEach((m, i) => {
      const old = a.matrices[i]!;
      if (step === 0.1) expect(m).toEqual(old);
      const pixels = Math.hypot(m[12]! - old[12]!, m[13]! - old[13]!) * 512;
      expect(pixels).toBeCloseTo(Math.round(pixels), 5);
      if (i === 0) expect(pixels).toBeCloseTo(Math.round(step), 5);
    });
  }
  const start = performance.now();
  for (let i = 0; i < 10000; i++) fit(camera, light, 4);
  console.info('four splits mean ms', (performance.now() - start) / 10000);
});

it('admits off-camera casters by default and honours explicit lightward reach', () => {
  const depth = (height: number, casterPadding?: number) => {
    const m = fit(camera, { ...light, casterPadding }, 1).matrices[0]!;
    return m[6]! * height - 8 * m[10]! + m[14]!;
  };
  expect(depth(40, 0)).toBeLessThan(0);
  expect(depth(40)).toBeGreaterThan(0);
  expect(depth(40)).toBeLessThan(1);
  expect(depth(90)).toBeLessThan(0);
  expect(depth(90, 80)).toBeGreaterThan(0);
  expect(depth(90, 80)).toBeLessThan(1);
});

it('keeps a tangent far corner inside after a nearly half-texel snap', () => {
  // Roll to put the far diagonal in the horizontal plane, then yaw until
  // the ray from the slice centre to that corner lies along light-space x.
  const diagonal = Math.hypot(24, 16),
    radius = Math.hypot(diagonal, 7.5);
  const s = 7.5 / radius,
    c = diagonal / radius;
  const bias = (0.49 * 2 * radius) / 32;
  const m = fit(
    {
      ...camera,
      forward: [s, 0, -c],
      up: [(c * 16) / diagonal, 24 / diagonal, (s * 16) / diagonal],
      position: [bias - 8.5 * s, 0, 8.5 * c],
    },
    { direction: [0, 0, -1], resolution: 32 },
    1
  ).matrices[0]!;
  const x = m[0]! * (bias + radius) + m[12]!;
  expect(x).toBeGreaterThan(0.99);
  expect(x).toBeLessThanOrEqual(1);
});

it('preserves scale and integer texel offsets while rotating the camera', () => {
  const original = fit(camera, light, 3);
  for (const angle of [0.002, 0.78, 1.6, 3.14]) {
    const rotated = fit({ ...camera, forward: [Math.sin(angle), 0, -Math.cos(angle)] }, light, 3);
    expect(rotated.texelSizes).toEqual(original.texelSizes);
    rotated.matrices.forEach((m, i) => {
      expect(m.slice(0, 12)).toEqual(original.matrices[i]!.slice(0, 12));
      for (const k of [12, 13]) expect(Number.isInteger(m[k]! * 512)).toBe(true);
    });
  }
});
