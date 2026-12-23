import { expect, it } from 'vitest';
import { buildLightTree, type TreeLight } from './light-tree';
import { chances, importance } from './reference';

function random(seed: number) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
function scatter(count: number, seed = 5): TreeLight[] {
  const next = random(seed);
  return Array.from({ length: count }, () => {
    const c = [next() * 8 - 4, next() * 3, next() * 8 - 4];
    const r = 0.01 + 0.1 * next();
    return { low: c.map((v) => v - r), high: c.map((v) => v + r), power: next() ** 4 * 50 };
  });
}

it('puts every light in one leaf, inside every box above it, and adds their power', () => {
  const lights = scatter(777);
  const { nodes, paths } = buildLightTree(lights);
  const floats = new Float32Array(nodes),
    words = new Uint32Array(nodes);
  expect(floats.length / 8).toBe(2 * 777 - 1);
  const seen = new Set<number>();
  lights.forEach((light, i) => {
    let index = 0;
    for (let level = 0; !(words[8 * index + 7]! & 0x80000000); level++) {
      expect(level).toBeLessThan(32);
      for (let k = 0; k < 3; k++) {
        expect(floats[8 * index + k]).toBeLessThanOrEqual(light.low[k]!);
        expect(floats[8 * index + 4 + k]).toBeGreaterThanOrEqual(light.high[k]!);
      }
      index = (paths[i]! >>> level) & 1 ? words[8 * index + 7]! : index + 1;
    }
    expect(words[8 * index + 7]! & 0x7fffffff).toBe(i);
    seen.add(index);
  });
  expect(seen.size).toBe(777);
  expect(floats[3]).toBeCloseTo(
    lights.reduce((a, l) => a + l.power, 0),
    1,
  );
});

it('never skips a light that could contribute', () => {
  const lights = scatter(200, 9);
  const tree = buildLightTree(lights);
  const next = random(3);
  for (let t = 0; t < 60; t++) {
    const p = [next() * 10 - 5, next() * 3, next() * 10 - 5];
    const n = [next() - 0.5, next() - 0.5, next() - 0.5];
    const length = Math.hypot(...n);
    const normal = n.map((v) => v / length);
    const chance = chances(tree, p, normal);
    const total = chance.reduce((a, b) => a + b, 0);
    lights.forEach((light, i) => {
      const reach = Array.from({ length: 8 }, (_, k) =>
        [0, 1, 2].reduce((sum, a) => sum + normal[a]! * (((k >> a) & 1 ? light.high : light.low)[a]! - p[a]!), 0),
      );
      if (light.power > 0 && Math.max(...reach) > 1e-6) expect(chance[i], `light ${i}`).toBeGreaterThan(0);
    });
    // A walk may end in a group that cannot reach the point. That adds no light, so it is no error.
    expect(total).toBeLessThan(1 + 1e-9);
  }
});

it('prefers near and strong lights over far and weak ones', () => {
  const at = (x: number, power: number) => ({ low: [x - 0.05, 1, -0.05], high: [x + 0.05, 1.1, 0.05], power });
  const near = chances(buildLightTree([at(0, 1), at(3, 1), at(6, 1), at(9, 1)]), [0, 0, 0], [0, 1, 0]);
  expect(near[0]).toBeGreaterThan(0.7);
  expect(near[0]! > near[1]! && near[1]! > near[2]! && near[2]! > near[3]!).toBe(true);
  const strong = chances(buildLightTree([at(-1, 1), at(1, 9)]), [0, 0, 0], [0, 1, 0]);
  expect(strong[1]! / strong[0]!).toBeCloseTo(9, 5);
});

it('stays within 32 turns for lights that keep halving their distance', () => {
  const lights = Array.from({ length: 300 }, (_, i) => {
    const x = 2 ** -(i % 100);
    return { low: [x, 0, 0], high: [x, 0, 0], power: 4 ** (i % 100) % 1e9 };
  });
  const { nodes, paths } = buildLightTree(lights);
  const words = new Uint32Array(nodes);
  lights.forEach((_, i) => {
    let index = 0,
      level = 0;
    for (; !(words[8 * index + 7]! & 0x80000000); level++) index = (paths[i]! >>> level) & 1 ? words[8 * index + 7]! : index + 1;
    expect(level).toBeLessThanOrEqual(32);
    expect(words[8 * index + 7]! & 0x7fffffff).toBe(i);
  });
});

it('accepts one light and rejects bad ones', () => {
  expect(new Uint32Array(buildLightTree([{ low: [0, 0, 0], high: [1, 1, 1], power: 2 }]).nodes)[7]).toBe(0x80000000);
  expect(() => buildLightTree([])).toThrow(/one light/);
  expect(() => buildLightTree([{ low: [1, 0, 0], high: [0, 0, 0], power: 1 }])).toThrow(/box of light 0/);
  expect(() => buildLightTree([{ low: [0, 0, 0], high: [0, 0, 0], power: NaN }])).toThrow(/power of light 0/);
  expect(importance([0, 0, 0], [0, 0, 0], 4, [0, -2, 0], [0, 1, 0])).toBeCloseTo(1, 12);
});
