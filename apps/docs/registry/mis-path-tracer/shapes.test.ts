import { expect, it } from 'vitest';
import {
  misDisc as disc,
  misOutline as outline,
  misSection as soften,
  misSheet as sheet,
  misSlab as slab,
  misTube as tube,
  misTurned as turned,
} from './shapes';

/** Every triangle must wind the way its normals point, or shadows and brush marks turn inside out. */
function check(mesh: ReturnType<typeof turned>) {
  const { positions, normals, uvs, indices } = mesh;
  expect(uvs.length / 2).toBe(positions.length / 3);
  expect([...positions, ...normals, ...uvs].every(Number.isFinite)).toBe(true);
  let faces = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * indices[i + k]!) as [number, number, number];
    const e = [0, 1, 2].map((k) => positions[b + k]! - positions[a + k]!),
      f = [0, 1, 2].map((k) => positions[c + k]! - positions[a + k]!);
    const n = [0, 1, 2].map((k) => e[(k + 1) % 3]! * f[(k + 2) % 3]! - e[(k + 2) % 3]! * f[(k + 1) % 3]!);
    if (Math.hypot(...n) < 1e-9) continue;
    faces++;
    expect(n.reduce((s, v, k) => s + v * (normals[a + k]! + normals[b + k]! + normals[c + k]!), 0)).toBeGreaterThan(0);
  }
  return faces;
}

it('builds shapes whose faces and normals agree', () => {
  expect(check(turned(soften([[0.4, 0], [1, 0], [1, 0.3], [0, 0.3]], 0.05), 32))).toBeGreaterThan(200);
  expect(check(slab([2, 0.4, 1.5], 0.2, 0.05))).toBeGreaterThan(400);
  expect(check(disc(0.5, 24))).toBe(24);
  expect(check(sheet(2, 3))).toBe(2);
  expect(check(tube([[0, 0, 0], [0, 0.2, 1], [0.3, 0, 2]], 0.05))).toBeGreaterThan(300);
  // Straight along each axis, and around a corner onto the axis its rings started from.
  for (const end of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1]] as [number, number, number][]) expect(check(tube([[0, 0, 0], end], 0.05))).toBe(400);
  expect(check(tube([[0, 0, 0], [0, 0, 1], [1, 0, 1], [2, 0, 1]], 0.05, { steps: 1 }))).toBe(120);
  expect(check(outline([[0, 0], [1, 0], [1, 1]]))).toBe(3);
});
