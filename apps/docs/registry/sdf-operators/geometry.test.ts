import { expect, it } from 'vitest';
import * as s from './sdf-operators';
type V = s.SdfOperatorsPoint;
const size: V = [1, 1, 1];
const fields = [
  (p: V) => s.sdfOperatorsSphere(p, 1),
  (p: V) => s.sdfOperatorsBox(p, size),
  (p: V) => s.sdfOperatorsRoundedBox(p, size, 0.25),
  (p: V) => s.sdfOperatorsCapsule(p, [0, -1, 0], [0, 1, 0], 0.5),
  (p: V) => s.sdfOperatorsTorus(p, 1, 0.5),
  (p: V) => s.sdfOperatorsCone(p, 1, 2),
  (p: V) => s.sdfOperatorsPlane(p, [0, 1, 0], 0),
];
it('matches brute force on independent boundary meshes in a symmetry octant', () => {
  // Cube faces offset by a spherical patch at corners and quarter cylinders along edges.
  const surfaces = fields.map(() => [] as V[]);
  for (let i = 0; i <= 128; i++)
    for (let j = 0; j <= 128; j++) {
      const u = i / 128,
        v = j / 128,
        a = (u * Math.PI) / 2,
        b = (v * Math.PI) / 2;
      const x = Math.cos(a),
        z = Math.sin(a),
        y = Math.sin(b),
        h = Math.cos(b);
      surfaces[0]!.push([x * h, y, z * h]);
      for (let axis = 0; axis < 3; axis++) {
        const spin = (x: number, y: number, z: number): V =>
          axis === 0 ? [x, y, z] : axis === 1 ? [z, x, y] : [y, z, x];
        surfaces[1]!.push(spin(1, u, v));
        surfaces[2]!.push(spin(1, 0.75 * u, 0.75 * v), spin(0.75 + 0.25 * x, 0.75 + 0.25 * z, 0.75 * v));
      }
      surfaces[2]!.push([0.75 + 0.25 * x * h, 0.75 + 0.25 * y, 0.75 + 0.25 * z * h]);
      surfaces[3]!.push([0.5 * x, v, 0.5 * z], [0.5 * x * h, 1 + 0.5 * y, 0.5 * z * h]);
      const r = 1 + 0.5 * Math.cos(2 * b);
      surfaces[4]!.push([r * x, 0.5 * Math.sin(2 * b), r * z]);
      surfaces[5]!.push([v * x, 0, v * z], [v * x, 2 - 2 * v, v * z]);
      surfaces[6]!.push([2 * u, 0, 2 * v]);
    }
  const errors = fields.map((field, i) => {
    let worst = 0;
    for (let k = 0; k < 24; k++) {
      const p: V = [(k % 7) / 4, (k % 11) / 6, (k % 13) / 8];
      let nearest = Infinity;
      for (const [x, y, z] of surfaces[i]!)
        nearest = Math.min(nearest, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2);
      worst = Math.max(worst, Math.abs(Math.sqrt(nearest) - Math.abs(field(p))));
    }
    return worst;
  });
  console.log('surface sampling errors', errors);
  expect(Math.max(...errors)).toBeLessThan(0.016);
  expect(fields.map((f) => f([0.25, 0.125, 0]) < 0)).toEqual([true, true, true, true, false, true, false]);
});
it('preserves unit slope on both sides of folds, seams and blends', () => {
  const sample = (p: V) => {
    const a = p[0],
      b = p[1];
    return [
      ...fields.map((f) => f(p)),
      s.sdfOperatorsUnion(a, b),
      s.sdfOperatorsIntersection(a, b),
      s.sdfOperatorsSubtract(a, b),
      s.sdfOperatorsSmoothUnion(a, b, 0.4),
      s.sdfOperatorsSmoothIntersection(a, b, 0.4),
      s.sdfOperatorsSmoothSubtract(a, b, 0.4),
      s.sdfOperatorsMirror(p)[0],
      s.sdfOperatorsSphere(s.sdfOperatorsRepeat(p, size), 0.25),
      s.sdfOperatorsTwist(p, -2)[2] / s.sdfOperatorsTwistBound(-2, 3),
    ];
  };
  let max = 0;
  for (let i = 0; i < 1024; i++) {
    const x = i / 256 - 2,
      y = Math.sin(i),
      z = Math.cos(i),
      v = sample([x, y, z]);
    sample([x + 0.003, y - 0.004, z]).forEach((d, j) => {
      max = Math.max(max, Math.abs(d - v[j]!) / 0.005);
    });
  }
  expect(max).toBeLessThanOrEqual(1 + 1e-10);
  expect(s.sdfOperatorsSmoothUnion(0, 0, 0.4)).toBeCloseTo(-0.1);
  expect(s.sdfOperatorsTwistBound(-2, 3)).toBe(7);
  expect(s.sdfOperatorsIntersection(3, 4)).toBe(4); // true distance to the negative quadrant is 5
});
it('rejects invalid parameters without changing arguments', () => {
  expect(() => s.sdfOperatorsRoundedBox(size, size, 2)).toThrow('r');
  expect(() => s.sdfOperatorsRepeat(size, [0, 1, 1])).toThrow('period');
  expect(() => s.sdfOperatorsPlane(size, size, 0)).toThrow('n');
  expect(() => s.sdfOperatorsTwist(size, NaN)).toThrow('rate');
  expect(size).toEqual([1, 1, 1]);
});

it('recovers a plane gradient with both sampling stencils', () => {
  const n: V = [0, 0.6, 0.8];
  const distance = (x: number, y: number, z: number) => s.sdfOperatorsPlane([x, y, z], n, 1);
  const central = s.sdfOperatorsNormal(
    [distance(1, 0, 0), distance(0, 1, 0), distance(0, 0, 1)],
    [distance(-1, 0, 0), distance(0, -1, 0), distance(0, 0, -1)],
  );
  const tetra = s.sdfOperatorsNormalTetra([
    distance(1, 1, 1), distance(1, -1, -1), distance(-1, 1, -1), distance(-1, -1, 1),
  ]);
  n.forEach((v, i) => {
    expect(central[i]).toBeCloseTo(v, 10);
    expect(tetra[i]).toBeCloseTo(v, 10);
  });
});

it('folds around the shape centre, not around an arbitrary cell origin', () => {
  const x = -0.45;
  const offset = 0.4;
  const folded = s.sdfOperatorsRepeat([x, 0, 0], size);
  // Translating after the fold selects the wrong copy: +0.55 instead of -0.15.
  expect(s.sdfOperatorsSphere([folded[0] - offset, 0, 0], 0.3)).toBeCloseTo(0.55, 12);
  const nearest = Math.min(...[-1, 0, 1].map(i => Math.abs(x - (offset + i)) - 0.3));
  expect(nearest).toBeCloseTo(-0.15, 12);
  expect(s.sdfOperatorsSphere(s.sdfOperatorsRepeat([x - offset, 0, 0], size), 0.3)).toBeCloseTo(nearest, 12);
});

it('keeps the cone exterior below the disk and signs the sloping side', () => {
  expect(s.sdfOperatorsCone([0, -0.5, 0], 1, 2)).toBeCloseTo(0.5);
  expect(s.sdfOperatorsCone([-1.3, -0.4, 0], 1, 2)).toBeCloseTo(0.5);
  expect(s.sdfOperatorsCone([0, 0.2, 0], 1, 2)).toBeCloseTo(-0.2);
  expect(s.sdfOperatorsCone([1, 1, 0], 1, 2)).toBeCloseTo(1 / Math.sqrt(5));
});

it('distinguishes smooth intersection and ordered subtraction inside and outside the blend', () => {
  // A 0.1 gap at k=0.2 adds 0.1²/(4 × 0.2) to the larger signed operand.
  expect(s.sdfOperatorsSmoothIntersection(0.1, 0.2, 0.2)).toBeCloseTo(0.2125, 12);
  expect(s.sdfOperatorsSmoothIntersection(-0.5, 0.1, 0.2)).toBe(0.1);
  expect(s.sdfOperatorsSmoothSubtract(-0.2, 0.1, 0.2)).toBeCloseTo(-0.0875, 12);
  expect(s.sdfOperatorsSmoothSubtract(-0.5, 0.1, 0.2)).toBe(-0.1);
});
