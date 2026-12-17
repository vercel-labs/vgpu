import { it, expect } from 'vitest';
import { Slime, posts } from './motion';
it('parts across the cut, conserves the particles and fuses on contact', () => {
  const s = new Slime();
  const n = s.drops.length;
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  s.slice();
  for (let i = 0; i < 40; i++) s.advance(1 / 30);
  expect(s.centers()).toHaveLength(2);
  expect(Math.abs(s.centers()[1]!.x - s.centers()[0]!.x)).toBeGreaterThan(3);
  for (let i = 0; i < 120; i++) s.advance(1 / 30);
  expect(s.centers()).toHaveLength(1);
  expect(s.drops).toHaveLength(n);
});
it('passes through the slot without entering the posts', () => {
  const s = new Slime();
  s.x = 5;
  let passed = 0;
  for (let i = 0; i < 120; i++) {
    s.advance(1 / 30);
    for (const p of s.drops)
      for (const [x, z, height] of posts)
        if (p.y < height + 0.239 && Math.hypot(x - p.x, z - p.z) < 1.09) passed++;
  }
  expect(passed).toBe(0);
  expect(s.centers()[0]!.x).toBeGreaterThan(3.9);
});
it('cuts only intersected bonds without adding a velocity impulse', () => {
  const s = new Slime();
  const start = s.bonds.slice();
  s.slice([-5, 5], [5, 5]);
  expect(s.bonds).toEqual(start);
  s.slice([-4, 0.3], [4, 0.3]);
  expect(s.centers()).toHaveLength(2);
  expect(s.drops.every((p) => p.vx === 0 && p.vy === 0 && p.vz === 0)).toBe(true);
  expect(s.centers().some((c) => c.z > 0.3)).toBe(true);
});
it('isolates a detached drop and grows the join only at contact', () => {
  const s = new Slime();
  const p = s.drops[0]!;
  p.x = -6;
  s.advance(1 / 120);
  expect(s.centers().some((g) => g.n === 1)).toBe(true);
  p.x = -2.1;
  p.y = s.drops[1]!.y;
  p.z = s.drops[1]!.z;
  s.advance(1 / 120);
  expect(s.centers()).toHaveLength(1);
  expect(s.bonds.filter((v, i) => v === 1 && i % s.drops.length === 0).length).toBeLessThan(5);
});

it('forms a narrow bridge before the rest of the cut heals', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  const cut = s.centers()[0]!.x;
  const left = s.drops.map((p) => p.x < cut);
  s.slice();
  function bridges() {
    let count = 0;
    for (let i = 0; i < s.drops.length; i++)
      for (let j = 0; j < i; j++) if (left[i] !== left[j] && s.bonds[i * s.drops.length + j] === 1) count++;
    return count;
  }
  expect(bridges()).toBe(0);
  for (let i = 0; i < 600 && s.centers().length > 1; i++) s.advance(1 / 120);
  const first = bridges();
  expect(first).toBeGreaterThan(0);
  for (let i = 0; i < 60; i++) s.advance(1 / 120);
  expect(bridges()).toBeGreaterThan(first * 3);
});
