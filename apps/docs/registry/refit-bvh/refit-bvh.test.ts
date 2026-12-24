import { expect, it } from 'vitest';
import { arrangeRefitBvh, refitBvhShape, REFIT_BVH_GAP } from './arrange';

let seed = 1;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const boxesOf = (points: number[][], half = 0.1) => Float32Array.from(points.flatMap(([x, y, z]) => [x! - half, y! - half, z! - half, 0, x! + half, y! + half, z! + half, 0]));

/** The total area of all the node boxes: what a random ray pays for. */
function cost(boxes: Float32Array, order: Uint32Array) {
  let sum = 0;
  for (let size = 4; size < order.length; size *= 4) for (let at = 0; at < order.length; at += size) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const item of order.subarray(at, at + size)) {
      if (item === REFIT_BVH_GAP) continue;
      for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k]!, boxes[8 * item + k]!); b[3 + k] = Math.max(b[3 + k]!, boxes[8 * item + 4 + k]!); }
    }
    const [x, y, z] = [b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!];
    if (x >= 0) sum += x * y + y * z + z * x;
  }
  return sum;
}

it('gives a shape whose node count tells the rest', () => {
  for (const count of [1, 2, 3, 8, 9, 100, 10_879, 16_384, 2 ** 20]) {
    const { slots, nodes, levels, top } = refitBvhShape(count);
    expect(slots).toBeGreaterThanOrEqual(2 * count);
    expect(nodes % 4).toBe(top);
    expect(levels.at(-1)).toEqual({ first: (nodes - top) / 4, count: slots / 4 });
    // The shader's stack holds 32 nodes and each level can leave three behind.
    expect(3 * (levels.length - 1) + top - 1).toBeLessThanOrEqual(32);
  }
  for (const count of [0, -1, 1.5, NaN, 2 ** 20 + 1]) expect(() => refitBvhShape(count)).toThrow(RangeError);
});

it('puts every item in exactly one slot, whatever the layout', () => {
  const line = Array.from({ length: 300 }, (_, i) => [i, 0, 0]), same = Array.from({ length: 300 }, () => [1, 2, 3]);
  const spread = Array.from({ length: 5000 }, () => [random() * 90, random() * 5, random() ** 4 * 40]), lopsided = [...same, [1e6, 0, 0]];
  for (const points of [[], [[0, 0, 0]], line, same, spread, lopsided]) {
    const order = arrangeRefitBvh(boxesOf(points), refitBvhShape(Math.max(1, points.length)).slots);
    expect([...order].filter((item) => item !== REFIT_BVH_GAP).sort((a, b) => a - b)).toEqual(points.map((_, i) => i));
  }
  // Even with no slot to spare.
  expect(new Set(arrangeRefitBvh(boxesOf(spread.slice(0, 4096)), 4096)).size).toBe(4096);
});

it('keeps boxes small', () => {
  const points = Array.from({ length: 4000 }, (_, i) => { const a = i * 2.4, r = 20 + (i % 7); return [r * Math.cos(a), (i % 40) * 0.5, r * Math.sin(a)]; });
  const boxes = boxesOf(points, 0.3), { slots } = refitBvhShape(points.length), listed = new Uint32Array(slots).fill(REFIT_BVH_GAP);
  points.forEach((_, i) => { listed[i] = i; });
  expect(cost(boxes, arrangeRefitBvh(boxes))).toBeLessThan(0.05 * cost(boxes, listed));
});

it('says what is wrong with its input', () => {
  expect(() => arrangeRefitBvh(new Float32Array(7))).toThrow('eight numbers');
  expect(() => arrangeRefitBvh(new Float32Array(8 * 5), 4)).toThrow('power of two');
  expect(() => arrangeRefitBvh(Float32Array.of(0, NaN, 0, 0, 1, 1, 1, 0))).toThrow('item 0 is not finite');
});
