import { expect, it } from 'vitest';
import { meshCurvature, suggestiveContourTest, suggestiveContourValue } from './suggestive-contours';

function patch(point: (x: number, y: number) => number[]) {
  const xyz: number[] = [],
    triangles: number[] = [];
  for (let j = 0; j < 13; j++)
    for (let i = 0; i < 13; i++) {
      xyz.push(...point((i - 6) / 40, (j - 6) / 40));
      const n = j * 13 + i;
      if (i * j) triangles.push(n - 14, n - 13, n, n - 14, n, n - 1);
    }
  return meshCurvature(xyz, triangles)[84];
}
it('recovers a cylinder and a sphere in inverse world units', () => {
  const a = patch((x, y) => [2 * Math.sin(x), y, 2 * Math.cos(x)]);
  expect(a.k1).toBeCloseTo(0.5, 4);
  expect(a.k2).toBeCloseTo(0, 4);
  expect(Math.abs(a.u[0])).toBeCloseTo(1, 4);
  const b = patch((x, y) => [x, y, Math.sqrt(9 - x * x - y * y)]);
  expect(b.k1).toBeCloseTo(1 / 3, 4);
  expect(b.k2).toBeCloseTo(1 / 3, 4);
  for (const d of b.derivative) expect(d).toBeCloseTo(0, 4);
});
it('recovers the directional third derivative of a rotated cubic at its inflection', () => {
  const a = patch((x, y) => [x, y, -((0.6 * x + 0.8 * y) ** 3) / 6]);
  const view = [0.6, 0.8, 1];
  expect(suggestiveContourValue(a.normal, view, a)).toBeCloseTo(0, 4);
  const t = suggestiveContourTest(a.normal, view, a, 0.4);
  expect(t.derivative).toBeCloseTo(1, 2);
  expect(t.accepted).toBe(true);
  expect(suggestiveContourTest(a.normal, view, a, 0.6).accepted).toBe(false);
});
it('rejects bad triples and leaves isolated or collinear vertices flat', () => {
  for (const bad of [[0], [0, 0, NaN]]) expect(() => meshCurvature(bad, [])).toThrow(RangeError);
  for (const bad of [[0], [0, -1, 0], [0, 0.5, 0], [0, 0, 1]])
    expect(() => meshCurvature([0, 0, 0], bad)).toThrow(RangeError);
  for (const p of meshCurvature([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0], [0, 1, 2]))
    expect([p.k1, p.k2, ...p.derivative]).toEqual([0, 0, 0, 0, 0, 0]);
});
