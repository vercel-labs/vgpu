import { expect, it } from 'vitest';
import { buildSahBvh, packSahBvhTriangles } from './sah-bvh';
const points = new Float32Array([3, 0, 0, 4, 1, 0, 4, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1]);
const ids = new Uint32Array([0, 1, 2, 3, 4, 5]);
it('splits two unit boxes at cost 5/3 and threads the root past both children', () => {
  for (const bins of [2, 16, 64]) {
    const { nodes, order } = buildSahBvh(points, ids, { bins });
    expect(nodes.length).toBe(24);
    expect([nodes[3], nodes[7], nodes[11], nodes[15], nodes[19], nodes[23]]).toEqual([3, 0, 0, 1, 1, 2]);
    expect([...order]).toEqual([1, 0]);
  }
});
it('rejects bad input without reordering caller buffers', () => {
  const before = points.slice();
  const indices = ids.slice();
  for (const bins of [1, 65, 2.5, NaN]) expect(() => buildSahBvh(points, ids, { bins })).toThrow(/bins/);
  expect(() => buildSahBvh(new Float32Array([0, NaN, 1]), ids)).toThrow(/positions/);
  expect(() => buildSahBvh(points, new Uint32Array([1, 2, 6]))).toThrow(/indices/);
  expect(() => buildSahBvh(points, ids.slice(1))).toThrow(/indices/);
  expect(points).toEqual(before);
  expect(ids).toEqual(indices);
});

it('rejects a split whose saved triangle work does not pay for the box test', () => {
  // Two overlapping unit boxes offset by 1/2: 1 + 12/8 = 2.5, above the leaf cost 2.
  const overlapping = points.map((v, i) => (i < 9 && i % 3 === 0 ? v - 2.5 : v));
  expect(buildSahBvh(overlapping, ids).nodes.length).toBe(8);
});
it('packs indexed triangles in input order, not leaf order, with vec3 padding', () => {
  expect([...packSahBvhTriangles(points, new Uint32Array([4, 1, 4]))]).toEqual([1, 1, 0, 0, 4, 1, 0, 0, 1, 1, 0, 0]);
  expect(() => packSahBvhTriangles(points, new Uint32Array([0, 1, 6]))).toThrow(/indices/);
  expect(packSahBvhTriangles(points, new Uint32Array())).toHaveLength(0);
});
