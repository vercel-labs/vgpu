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
it('keeps a detached speck passive while the creature follows the pointer', () => {
  const s = new Slime();
  const p = s.drops[0]!;
  p.x = -6;
  s.x = 3;
  for (let i = 0; i < 15; i++) s.advance(1 / 30);
  expect(s.creatures()).toHaveLength(1);
  expect(s.creatures()[0]!.x).toBeGreaterThan(1);
  expect(p.x).toBe(-6);
  s.slice();
  expect(s.creatures()).toHaveLength(2);
});
it('recovers a round footprint after stretching past a peg', () => {
  const s = new Slime();
  let peak = 0;
  function aspect() {
    const c = s.centers()[0]!;
    let xx = 0,
      zz = 0,
      xz = 0;
    for (const [i, p] of s.drops.entries()) {
      if (s.component(i) !== c.id) continue;
      const x = p.x - c.x,
        z = p.z - c.z;
      xx += x * x;
      zz += z * z;
      xz += x * z;
    }
    const diff = Math.hypot(xx - zz, 2 * xz);
    return Math.sqrt((xx + zz + diff) / (xx + zz - diff));
  }
  for (let i = 0; i < 360; i++) {
    if (i === 14) s.x = -1.5;
    if (i === 52) s.slice([-1.85, -4], [-1.4, 4]);
    if (i === 170) s.x = 4.25;
    if (i === 243) {
      s.x = -1.25;
      s.z = 0.55;
    }
    s.advance(1 / 30);
    if (i > 185) peak = Math.max(peak, aspect());
  }
  expect(peak).toBeGreaterThan(1.45);
  expect(aspect()).toBeLessThan(1.3);
}, 15000);
it('looks and loads against the floor before launching from rest', () => {
  const s = new Slime();
  for (let i = 0; i < 60; i++) s.advance(1 / 30);
  const before = s.centers()[0]!;
  s.x = -4;
  for (let i = 0; i < 5; i++) s.advance(1 / 30);
  const load = s.centers()[0]!;
  expect(s.drive.lookX).toBeLessThan(-0.6);
  expect(load.x).toBeGreaterThan(before.x + 0.04);
  expect(load.y).toBeLessThan(before.y - 0.04);
  for (let i = 0; i < 18; i++) s.advance(1 / 30);
  // Still in transit after 0.77 s, not parked after one lunge.
  const cruise = s.centers()[0]!.x;
  expect(cruise).toBeLessThan(-1);
  expect(cruise).toBeGreaterThan(-2.5);
  const speed = () => Math.abs(s.drops.reduce((v, p) => v + p.vx, 0) / s.drops.length);
  const moving = speed();
  expect(moving).toBeGreaterThan(3);
  for (let i = 0; i < 22; i++) s.advance(1 / 30);
  expect(s.centers()[0]!.x).toBeCloseTo(-4, 0);
  expect(speed()).toBeLessThan(moving * 0.25);
});

it('holds the initial flinch before steering apart and winds up before seeking', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  s.slice();
  s.advance(1 / 30);
  expect(Math.abs(s.drive.flee)).toBe(0);
  expect(s.drive.squeeze).toBeLessThan(0);
  let fleeing = false,
    loaded = false,
    launched = false;
  for (let i = 0; i < 120; i++) {
    s.advance(1 / 30);
    if (s.drive.flee < 0) fleeing = true;
    if (fleeing && s.drive.seek < 0) loaded = true;
    if (loaded && s.drive.seek > 0) launched = true;
  }
  expect(launched).toBe(true);
});

it('breathes while idle and blinks independently with repeatable reset', () => {
  const s = new Slime();
  const rest = [];
  const blinks: number[] = [];
  let closed = false;
  for (let i = 0; i < 540; i++) {
    s.drive.step(1 / 30, 0, 0, 0, 0, false);
    rest.push(s.drive.rest);
    const shut = s.drive.eyes[2] < 0.25;
    if (shut && !closed) blinks.push(i);
    closed = shut;
    if (blinks.length === 1 && shut) expect(s.drive.otherLid).toBe(1);
  }
  expect(Math.max(...rest) - Math.min(...rest)).toBeGreaterThan(0.05);
  expect(blinks.length).toBeGreaterThanOrEqual(3);
  expect(blinks[2]! - blinks[1]!).not.toBe(blinks[1]! - blinks[0]!);
  s.reset();
  s.drive.step(1 / 30, 0, 0, 0, 0, false);
  expect(s.drive.rest).toBe(rest[0]);
});
