import { it, expect } from 'vitest';
import { previewGoal } from './scene';
import { Slime, posts } from './motion';
it('parts across the cut, conserves the particles and fuses on contact', () => {
  const s = new Slime();
  const n = s.drops.length;
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  // Keep the manual cut clear of both obstacles; the next test exercises collisions.
  for (const p of s.drops) p.z += 3;
  s.z = 3;
  s.slice();
  for (let i = 0; i < 40; i++) s.advance(1 / 30);
  expect(s.centers()).toHaveLength(2);
  expect(Math.abs(s.centers()[1]!.x - s.centers()[0]!.x)).toBeGreaterThan(3);
  for (let i = 0; i < 120; i++) s.advance(1 / 30);
  expect(s.centers()).toHaveLength(1);
  expect(s.drops).toHaveLength(n);
});
it('hops over the low peg, streams around both sides of the tall one and emerges together', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  let above = 0,
    streams = 0,
    airborne = false,
    hops = 0,
    penetrations = 0;
  let separateFrames = 0,
    reunited = false;
  for (let i = 0; i < 330; i++) {
    previewGoal(s, i / 30);
    s.advance(1 / 30);
    let over = 0,
      near = 0,
      far = 0;
    for (const p of s.drops) {
      for (const [x, z, height, radius] of posts)
        if (p.y < height + 0.239 && Math.hypot(x - p.x, z - p.z) < radius + 0.239) penetrations++;
      if (Math.hypot(p.x - posts[1][0], p.z - posts[1][1]) < 0.84 && p.y >= 1.09) over++;
      if (i > 115 && Math.abs(p.z - posts[0][1]) < 0.6 && p.y < posts[0][2]) {
        if (p.x > posts[0][0]) near++;
        else far++;
      }
    }
    above = Math.max(above, over);
    streams = Math.max(streams, Math.min(near, far));
    const bodies = s.creatures();
    if (i > 115 && i < 230) {
      if (
        bodies.length === 2 &&
        bodies.some((g) => g.x < posts[0][0]) &&
        bodies.some((g) => g.x > posts[0][0])
      )
        separateFrames++;
      if (separateFrames > 0 && bodies.length === 1 && bodies[0]!.z > 2 && bodies[0]!.n > 230)
        reunited = true;
    }
    const soaring = s.drops.every((p, j) => s.component(j) !== bodies[0]!.id || p.y > 0.31);
    if (soaring && !airborne) hops++;
    airborne = soaring;
  }
  expect(penetrations).toBe(0);
  expect(above).toBeGreaterThan(15);
  expect(streams).toBeGreaterThan(15);
  expect(hops).toBeGreaterThanOrEqual(3);
  expect(s.creatures()).toHaveLength(1);
  expect(separateFrames).toBeGreaterThanOrEqual(8);
  expect(reunited).toBe(true);
}, 15000);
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
  s.z = 3;
  for (let i = 0; i < 55; i++) s.advance(1 / 30);
  expect(s.creatures()).toHaveLength(1);
  expect(s.creatures()[0]!.z).toBeGreaterThan(1);
  expect(p.x).toBe(-6);
  s.slice();
  expect(s.creatures()).toHaveLength(2);
});
it('recovers a round footprint after stretching past a peg', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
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
  // Play the full tour: at 12 seconds the body is still hopping home.
  for (let i = 0; i < 420; i++) {
    previewGoal(s, i / 30);
    s.advance(1 / 30);
    if (i > 130) peak = Math.max(peak, aspect());
  }
  expect(peak).toBeGreaterThan(1.45);
  // Hold the last target. Require a half-second at rest within two seconds,
  // rather than sampling a particular airborne or landing frame.
  let idleFrames = 0;
  for (let i = 0; i < 60 && idleFrames < 15; i++) {
    s.advance(1 / 30);
    const c = s.centers()[0]!;
    const atRest = s.drive.phase === 'idle' && Math.hypot(c.x - s.x, c.z - s.z) < 0.5;
    idleFrames = atRest ? idleFrames + 1 : 0;
  }
  expect(idleFrames).toBe(15);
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
  expect(load.x).toBeGreaterThan(before.x + 0.03);
  expect(load.y).toBeLessThan(before.y - 0.04);
  let peak = 0;
  for (let i = 0; i < 30; i++) {
    s.advance(1 / 30);
    peak = Math.max(peak, s.creatures()[0]!.y);
  }
  expect(peak).toBeGreaterThan(load.y + 0.25);
  expect(s.centers()[0]!.x).toBeLessThan(-1);
});
it('flinches, springs apart and leaves the floor on the return hop', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  s.slice();
  s.advance(1 / 30);
  expect(s.drive.phase).toBe('shock');
  expect(s.drive.squeeze).toBeLessThan(0);
  let waited = false,
    loaded = false,
    returnFlight = false;
  for (let i = 0; i < 180; i++) {
    s.advance(1 / 30);
    if (s.drive.phase === 'wait') waited = true;
    if (waited && s.drive.phase === 'load') loaded = true;
    if (
      loaded &&
      s.drive.phase === 'flight' &&
      s.creatures().length === 2 &&
      s.creatures().every((c) => {
        const members = s.drops.filter((_, i) => s.component(i) === c.id);
        return members.filter((p) => p.y > 0.31).length > members.length * 0.9;
      })
    )
      returnFlight = true;
  }
  expect(returnFlight).toBe(true);
  expect(s.creatures()).toHaveLength(1);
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
it('cannot change horizontal momentum by steering in free flight', () => {
  const s = new Slime();
  for (const p of s.drops) {
    p.y += 2;
    p.x -= 1;
    p.vx = 2;
    p.vz = -1;
  }
  s.x = -4;
  s.z = 3;
  for (let i = 0; i < 6; i++) s.advance(1 / 30);
  expect(s.drops.reduce((sum, p) => sum + p.vx, 0) / s.drops.length).toBeCloseTo(2, 6);
  expect(s.drops.reduce((sum, p) => sum + p.vz, 0) / s.drops.length).toBeCloseTo(-1, 6);
});
it('reaches the same uncut split at the card frame on a 60 Hz display', () => {
  const s = new Slime();
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  let tick = 0;
  for (let i = 0; i < 342; i++) s.advance(1 / 60, () => previewGoal(s, tick++ / 120));
  const groups = s.creatures();
  expect(groups).toHaveLength(2);
  expect(groups.every((g) => g.n > 100)).toBe(true);
  expect(Math.abs(groups[0]!.x - groups[1]!.x)).toBeGreaterThan(3);
}, 10000);
