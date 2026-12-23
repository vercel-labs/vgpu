/**
 * Rods tied together wherever they touch: branches, poles, struts, wicker. The whole stands still for as long as
 * something whole leads down to the ground. Weaken it anywhere and what is cut off snaps, falls and piles up.
 *
 *   const rods = await createBreakableRods(gpu, { points, counts });
 *   rods.strength.write(strength);               // one number per point; 0 or less breaks it there
 *   frame(gpu, (f) => rods.encode(f, 1 / 60));   // then draw from rods.shown
 */
import { compute, storage, texture, type Compute, type Frame, type Gpu, type StorageBuffer, type Texture } from 'vgpu';
import fallShader from './passes/fall.wgsl';
import holdShader from './passes/hold.wgsl';
import restoreShader from './passes/restore.wgsl';
import showShader from './passes/show.wgsl';

export type Vec3 = readonly [number, number, number];

export interface BreakableRodsControls {
  /** Metres a part may reach out sideways from the foot that carries it. Default 1000: any distance. */
  readonly overhang?: number;
  /**
   * How strong the rods are: the longest level rod, in metres, that would carry its own weight when held at one
   * end. Ties hold in proportion. Shorter is more brittle. Default 3.
   */
  readonly span?: number;
  /** Metres per second squared. Default [0, -9.81, 0]. */
  readonly gravity?: Vec3;
  /** Share of its speed a falling point loses to the air each second. Default 0.3. */
  readonly drag?: number;
  /** Friction: 0 is ice, 1 hardly slides. Default 0.6. */
  readonly grip?: number;
}
export interface BreakableRodsOptions extends BreakableRodsControls {
  /** `[x, y, z, radius]` per point, metres, one rod after the other, evenly spaced along each. */
  readonly points: Float32Array;
  /** How many points each rod has. */
  readonly counts: readonly number[];
  /** Rods are tied where the gap between them is at most this, metres. Default 0.02. */
  readonly tie?: number;
  /** Height of the ground. Points that touch it are feet. Default 0. */
  readonly ground?: number;
  /** How far apart fallen points keep, metres. Default 0.9 of the spacing of the points. */
  readonly gap?: number;
}
export interface BreakableRods {
  /** One number per point, for you to write: 1 is sound, and at 0 or less it breaks there for good. */
  readonly strength: StorageBuffer;
  /** Where every point is now. The fourth number is -1 while it stands, and 0 or more once it has come loose. */
  readonly places: StorageBuffer;
  /** How fast every point moves, metres per second. */
  readonly speeds: StorageBuffer;
  /** Place and turn of every point, for vertex shaders. Read it with `rodPoint`. */
  readonly shown: Texture;
  readonly count: number;
  set(controls: BreakableRodsControls): void;
  /** Advance by `dt` seconds. */
  encode(frame: Frame, dt: number): void;
  /** Whole and standing again from the next `encode` on, with a strength of 1 everywhere. */
  reset(): void;
  dispose(): void;
}

function fail(field: string, rule: string, got?: unknown): never {
  throw new RangeError(`breakableRods: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
}
function number(field: string, value: number, low: number, high: number): number {
  if (!Number.isFinite(value) || value < low || value > high) fail(field, `must be from ${low} to ${high}`, value);
  return value;
}
const NONE = 0xffffffff, TIES = 6, SUBSTEPS = 8, PASSES = 8;

/** Who holds on to whom, and how many steps it is from every point to the ground. */
export function breakableRodsPlan(points: Float32Array, counts: readonly number[], options: { tie?: number; ground?: number } = {}) {
  const tie = number('tie', options.tie ?? 0.02, 0, 1e3), ground = number('ground', options.ground ?? 0, -1e6, 1e6);
  const count = points.length / 4;
  if (!(points instanceof Float32Array) || !Number.isInteger(count) || count < 1) fail('points', 'must be a Float32Array of four numbers a point');
  if (count > 65535 * 64) fail('points', 'must hold at most 4194240 points', count);
  if (!points.every(Number.isFinite)) fail('points', 'must be finite numbers');
  if (counts.some((c) => c > 128)) fail('counts', 'must be at most 128 points a rod', Math.max(...counts));
  if (!counts.every((c) => Number.isInteger(c) && c >= 1) || counts.reduce((s, c) => s + c, 0) !== count) fail('counts', `must be whole numbers that add up to the ${count} points`);
  const links = new Uint32Array(8 * count).fill(NONE), bonds = new Uint32Array(count), rod = new Uint32Array(count), lengths: number[] = [];
  const far = (i: number, j: number) => Math.hypot(points[4 * i]! - points[4 * j]!, points[4 * i + 1]! - points[4 * j + 1]!, points[4 * i + 2]! - points[4 * j + 2]!);
  let first = 0, thickest = 0;
  counts.forEach((c, r) => {
    for (let i = first; i < first + c; i++) {
      links[8 * i] = first;
      links[8 * i + 1] = first + c - 1;
      rod[i] = r;
      thickest = Math.max(thickest, number(`points[${4 * i + 3}]`, points[4 * i + 3]!, 0, 1e3));
      if (i < first + c - 1) { bonds[i] = 1; lengths.push(far(i, i + 1)); }
    }
    first += c;
  });
  const spacing = lengths.sort((a, b) => a - b)[lengths.length >> 1] ?? Math.max(2 * thickest, 1e-3);
  // Every pair of rods that touches, closest first, while both points have a tie to spare.
  const width = Math.max(2 * thickest + tie, 1e-6), cells = new Map<string, number[]>();
  const cell = (i: number) => [0, 1, 2].map((a) => Math.floor(points[4 * i + a]! / width));
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = cell(i) as [number, number, number];
    for (let c = 0; c < 27; c++) for (const j of cells.get(`${x + (c % 3) - 1},${y + (Math.floor(c / 3) % 3) - 1},${z + Math.floor(c / 9) - 1}`) ?? []) {
      const gap = far(i, j) - points[4 * i + 3]! - points[4 * j + 3]!;
      if (rod[i] !== rod[j] && gap <= tie) pairs.push([gap, j, i]);
    }
    const key = `${x},${y},${z}`, list = cells.get(key);
    if (list) list.push(i); else cells.set(key, [i]);
  }
  const used = new Uint8Array(count);
  const bind = (i: number, j: number) => { links[8 * i + 2 + used[i]!] = j; bonds[i]! |= 2 << used[i]!; used[i]!++; };
  // A first round only joins what is still apart, so crowded points cannot shut a rod out. The second adds the rest.
  const group = counts.map((_, r) => r), later: typeof pairs = [];
  const root = (r: number): number => { while (group[r] !== r) r = group[r] = group[group[r]!]!; return r; };
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  for (const round of [pairs, later]) for (const pair of round) {
    const [, i, j] = pair, a = root(rod[i]!), b = root(rod[j]!);
    if (round === pairs && a === b) { later.push(pair); continue; }
    if (used[i]! >= TIES || used[j]! >= TIES) continue;
    group[a] = b;
    bind(i, j);
    bind(j, i);
  }
  // Walk up from the ground.
  const steps = new Uint32Array(2 * count).fill(NONE);
  let front: number[] = [], highest = 0;
  for (let i = 0; i < count; i++) if (points[4 * i + 1]! - points[4 * i + 3]! <= ground + 0.25 * spacing) { steps[2 * i] = 0; steps[2 * i + 1] = i; front.push(i); }
  while (front.length) {
    const next: number[] = [];
    for (const i of front) {
      const around = [...links.subarray(8 * i + 2, 8 * i + 2 + used[i]!)];
      if (i > links[8 * i]!) around.push(i - 1);
      if (i < links[8 * i + 1]!) around.push(i + 1);
      for (const j of around) if (steps[2 * j] === NONE) { highest = steps[2 * j] = steps[2 * i]! + 1; steps[2 * j + 1] = steps[2 * i + 1]!; next.push(j); }
    }
    front = next;
  }
  const loose = steps.reduce((n, s, i) => n + Number(i % 2 === 0 && s === NONE), 0);
  return { count, links, bonds, steps, spacing, highest, /** Points nothing holds up: they fall at once. */ loose };
}

/**
 * A tube around every rod, made to come apart: each point has three rings, around itself and halfway to both
 * neighbours. Draw it with `rodSkin`. `shape` scales the radius: rod, place along it in points, angle around it.
 */
export function breakableRodsSkin(points: Float32Array, counts: readonly number[], options: { sides?: number; shape?: (rod: number, along: number, angle: number) => number } = {}) {
  const { sides = 7, shape = () => 1 } = options;
  if (!Number.isInteger(sides) || sides < 3 || sides > 64) fail('sides', 'must be a whole number from 3 to 64', sides);
  const total = counts.reduce((s, c) => s + c, 0), vertices = 3 * sides * total;
  if (points.length !== 4 * total) fail('counts', `must add up to the ${points.length / 4} points`);
  const positions = new Float32Array(3 * vertices), offsets = new Float32Array(3 * vertices), across = new Float32Array(3 * vertices), strides = new Float32Array(3 * vertices);
  const pieces = new Uint32Array(vertices), indices = new Uint32Array(12 * sides * total);
  const unit = (v: number[]) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  /** v without what it has along the unit vector u. */
  const square = (v: number[], u: number[]) => { const d = v.reduce((s, x, k) => s + x * u[k]!, 0); return unit(v.map((x, k) => x - d * u[k]!)); };
  let first = 0, vertex = 0, index = 0;
  counts.forEach((count, rod) => {
    const at = (i: number) => [...points.subarray(4 * (first + i), 4 * (first + i) + 3)];
    // One frame per point, carried along the rod so the skin never twists.
    let ref = [0.31, 0.21, 0.93];
    const frames = Array.from({ length: count }, (_, i) => {
      const a = at(Math.max(i - 1, 0)), along = count > 1 ? unit(at(Math.min(i + 1, count - 1)).map((v, k) => v - a[k]!)) : [0, 1, 0];
      if (i === 0 && Math.abs(ref.reduce((s, x, k) => s + x * along[k]!, 0)) > 0.9) ref = [0.93, 0.31, 0.21];
      ref = square(ref, along);
      return { place: at(i), along, ref, radius: points[4 * (first + i) + 3]! };
    });
    for (let i = 0; i < count; i++) for (const side of [-1, 0, 1]) {
      const own = frames[i]!, next = side ? frames[i + side] : undefined, ring = vertex;
      const place = next ? own.place.map((v, k) => (v + next.place[k]!) / 2) : own.place, along = next ? unit(own.along.map((v, k) => v + next.along[k]!)) : own.along;
      // Between two points both rings take the frame of the first, so they match.
      const u = square((side < 0 && next ? next : own).ref, along), w = [along[1]! * u[2]! - along[2]! * u[1]!, along[2]! * u[0]! - along[0]! * u[2]!, along[0]! * u[1]! - along[1]! * u[0]!];
      const radius = next ? (own.radius + next.radius) / 2 : own.radius, end = side !== 0 && !next;
      for (let k = 0; k < sides; k++, vertex++) {
        const angle = (k / sides) * 2 * Math.PI, r = radius * shape(rod, i + side / 2, angle) * (end ? 0.15 : 1);
        for (let a = 0; a < 3; a++) {
          const out = r * (u[a]! * Math.cos(angle) + w[a]! * Math.sin(angle));
          across[3 * vertex + a] = out;
          positions[3 * vertex + a] = place[a]! + out;
          offsets[3 * vertex + a] = place[a]! + out - own.place[a]!;
          if (next) strides[3 * vertex + a] = next.place[a]! - own.place[a]!;
        }
        pieces[vertex] = 4 * (first + i) + (next ? side : 0) + 1;
        if (side < 1) {
          const b = ring + ((k + 1) % sides);
          indices.set([vertex, b, b + sides, vertex, b + sides, vertex + sides], index);
          index += 6;
        }
      }
    }
    first += count;
  });
  return { positions, offsets, across, strides, pieces, indices };
}

export async function createBreakableRods(gpu: Gpu, options: BreakableRodsOptions): Promise<BreakableRods> {
  const { points, counts, ground = 0 } = options;
  const plan = breakableRodsPlan(points, counts, options);
  const { count, spacing } = plan;
  const gap = number('gap', options.gap ?? 0.9 * spacing, 1e-6, 1e3);
  let controls: BreakableRodsControls = { ...options };
  const settle = (c: BreakableRodsControls) => {
    const gravity = c.gravity ?? [0, -9.81, 0];
    if (!Array.isArray(gravity) || gravity.length !== 3 || !gravity.every(Number.isFinite)) fail('gravity', 'must be three finite numbers', gravity);
    const span = number('span', c.span ?? 3, 0.01, 1e4), small = 1 / 60 / SUBSTEPS;
    return { gravity: [...gravity] as [number, number, number], overhang: number('overhang', c.overhang ?? 1000, 0, 1e6),
      // At its held end a level rod bends with half its weight times its length; a tie carries that rod twice over.
      bend: (9.81 * span * span) / (2 * spacing), slack: Math.max(((2 * 9.81 * span) / spacing) * 5 * small * small, 0.05 * spacing),
      drag: number('drag', c.drag ?? 0.3, 0, 1e3), grip: number('grip', c.grip ?? 0.6, 0, 10) };
  };
  let rules = settle(controls);
  const buffers: StorageBuffer[] = [], passes: Compute[] = [];
  const buffer = (bytes: number) => { const b = storage(gpu, bytes, 'read-write'); buffers.push(b); return b; };
  const rest = buffer(16 * count), links = buffer(32 * count), bonds = buffer(4 * count), strength = buffer(4 * count);
  const steps = [buffer(8 * count), buffer(8 * count)] as const, state = [buffer(64 * count), buffer(64 * count)] as const, places = buffer(16 * count), speeds = buffer(16 * count), built = buffer(8 * count);
  const heads = buffer(4 * 16384), following = buffer(8 * count), forces = buffer(16 * count), strain = buffer(4 * count);
  const shown = texture(gpu, { kind: '2d', size: [256, 2 * Math.ceil(count / 256)], format: 'rgba32float', usage: ['texture_binding', 'storage_binding', 'copy_src'], label: 'breakable-rods' });
  const standing = Float32Array.from(points, (v, i) => (i % 4 === 3 ? -1 : v));
  // Place, speed, turn and spin of each point, at rest.
  const still = Float32Array.from({ length: 16 * count }, (_, i) => (i % 16 < 4 ? standing[4 * (i >> 4) + (i % 16)]! : i % 16 === 11 ? 1 : 0));
  let disposed = false;
  const active = () => { if (disposed) throw new Error('breakableRods: used after dispose().'); };
  const sound = () => strength.write(new Float32Array(count).fill(1));
  let restoring = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const p of passes) p.dispose();
    shown.destroy();
    for (const b of buffers) (b as { destroy?: () => void }).destroy?.();
  }
  try {
    rest.write(points.slice());
    links.write(plan.links);
    bonds.write(plan.bonds.slice());
    for (const b of [built, ...steps]) b.write(plan.steps.slice());
    for (const b of state) b.write(still.slice());
    places.write(standing.slice());
    sound();
    const pass = (shader: typeof fallShader, entry: string, set: Record<string, unknown>) => {
      const p = compute(gpu, shader, { label: `breakable-rods-${entry}`, entry, set });
      passes.push(p);
      return p;
    };
    const restore = pass(restoreShader, 'main', { rest, links, built, bonds, strain, steps: steps[0], state: state[0], places });
    const cut = pass(holdShader, 'snap', { rest, links, bonds, strength, strain, stepsIn: steps[0], places });
    const hold = [0, 1].map((k) => pass(holdShader, 'hold', { rest, links, bonds, strength, stepsIn: steps[k], stepsOut: steps[1 - k] }));
    const clear = pass(fallShader, 'clear', { heads });
    // Small steps go back and forth between two copies of the state.
    const small = [0, 1].map((k) => ({
      sort: pass(fallShader, 'sort', { stateIn: state[k], heads, following }),
      push: pass(fallShader, 'push', { rest, links, bonds, stateIn: state[k], firsts: heads, chains: following, pushes: forces }),
      move: pass(fallShader, 'advance', { rest, links, bonds, steps: steps[0], stateIn: state[k], stateOut: state[1 - k], forces, strain }),
    }));
    const show = pass(showShader, 'main', { bonds, state: state[0], places, speeds, shown });
    await Promise.all(passes.map((p) => p.compile()));
    const groups = Math.ceil(count / 64);
    const limit = 2 * plan.highest + 64;
    return {
      strength, places, speeds, shown, count,
      set(next) {
        active();
        const merged = { ...controls, ...next };
        rules = settle(merged);
        controls = merged;
      },
      encode(frame, dt) {
        active();
        if (!(dt > 0 && dt <= 0.1)) fail('dt', 'must be above 0 and at most 0.1 seconds', dt);
        const h = dt / SUBSTEPS;
        const now = { ...rules, dt: h, count, limit, ground, gap, spacing, pad0: 0, pad1: 0 };
        for (const p of passes) if (p !== clear) p.set({ rules: now });
        frame.computePass({ label: 'breakable-rods' }, (run) => {
          if (restoring) run.dispatch(restore, groups);
          run.dispatch(cut, groups);
          for (let i = 0; i < PASSES; i++) run.dispatch(hold[i % 2]!, groups);
          for (let s = 0; s < SUBSTEPS; s++) {
            const { sort, push, move } = small[s % 2]!;
            run.dispatch(clear, 256);
            for (const p of [sort, push, move]) run.dispatch(p, groups);
          }
          run.dispatch(show, groups);
        });
        restoring = false;
      },
      reset() {
        active();
        restoring = true;
        sound();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
