import { it, expect } from 'vitest';
import { Slime, posts } from './motion';
it('parts across the cut, conserves the particles and fuses on contact', () => {
  const s = new Slime();
  const n = s.drops.length;
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  s.slice();
  for (let i = 0; i < 40; i++) s.advance(1 / 30);
  expect(s.centers()).toHaveLength(2);
  expect(s.centers()[1]!.x - s.centers()[0]!.x).toBeGreaterThan(3);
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
