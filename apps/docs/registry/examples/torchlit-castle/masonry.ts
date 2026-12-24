// Squared stone in mixed sizes, laid the way a mason would, because nothing holds it but weight:
// courses in running bond, stones that reach through two courses, bonded corners, overhanging
// battlements, and curtain walls two leaves thick.
import { MATERIAL, spin, TORCH, type Body, type Quat, type Vec3 } from './bodies';

export const JOINT = 0.004;
/** How far a bracket sticks out of its wall, and where its torch stands. */
const REACH = 0.36, STAND = 0.22;

type Course = { readonly y: number; readonly h: number };
/** An opening: its middle along the wall, half its width, and between which heights. */
export type Hole = { readonly s: number; readonly half: number; readonly from: number; readonly to: number };
/** A stone through the wall with a torch on each end that sticks out. */
export type Bracket = { readonly s: number; readonly y: number; readonly out?: boolean; readonly in?: boolean };
/** A stretch of a course that is not laid as usual: middle, half width, and what goes there instead. */
type Cut = readonly [s: number, half: number, instead?: number | Bracket];
type Lay = (middle: number, size: number) => void;
type Sides<T> = readonly [front: readonly T[], right: readonly T[], back: readonly T[], left: readonly T[]];

const { abs, cos, max, min, PI, round, sin } = Math;

/**
 * Lay one stretch of a course from `s0` to `s1`. Odd courses start with half a stone, so joints
 * stagger, and `vary` moves each joint by up to 14% of a stone.
 */
export function stretch(s0: number, s1: number, odd: boolean, lay: Lay, length: number, vary: () => number): void {
  const span = s1 - s0, n = max(1, round(span / length)), step = span / n, joints = [s0];
  for (let i = odd && n > 1 ? 0.5 : 1; i < n; i++) joints.push(s0 + i * step + (vary() - 0.5) * 0.28 * step);
  joints.push(s1);
  for (let i = 1; i < joints.length; i++) lay((joints[i - 1]! + joints[i]!) / 2, joints[i]! - joints[i - 1]!);
}

/** What is left of a line from `s0` to `s1` between the cuts. */
export function between(s0: number, s1: number, cuts: readonly Cut[]): [number, number][] {
  const left: [number, number][] = [];
  let at = s0;
  for (const [a, b] of cuts.map(([c, w]) => [c - w, c + w] as const).sort((p, q) => p[0] - q[0])) {
    if (a > at + 0.05) left.push([at, a]);
    at = max(at, b);
  }
  if (at < s1 - 0.05) left.push([at, s1]);
  return left;
}

/** A mason adds stones and timber to `bodies` and torches to `fires`. */
export function createMason(bodies: Body[], fires: Body[], next: () => number) {
  const some = (a: number, b: number) => a + (b - a) * next();
  /** Most stones stand a few millimetres proud of the wall, and one in six by some centimetres. */
  const proud = () => (next() < 0.16 ? some(0.02, 0.045) : 0.012 * next());
  let ground = 0; // moss is thick here and patchy higher up

  function stone(x: number, y: number, z: number, yaw: number, half: Vec3, more?: Partial<Body>) {
    const moss = min(1, 0.7 * Math.exp((ground - y) / 1.9) + 0.8 * next() ** 5);
    bodies.push({ at: [x, y, z], turn: spin(yaw), half, friction: 0.8, bounce: 0.02, material: MATERIAL.stone, tint: next() + Math.floor(7.99 * moss), ...more });
  }
  /** Indoors one torch stands in for a whole fire, so that the windows glow. */
  function torch(x: number, y: number, z: number, yaw = 0, bright = 1) {
    fires.push({ at: [x, y + TORCH[1], z], turn: spin(yaw), half: TORCH, density: 0.5, friction: 0.9, bounce: 0.05, material: MATERIAL.torch, tint: next(), bright });
  }

  /** Courses in pairs of one height, split unevenly, so that a tall stone can fill both. */
  function courses(from: number, height: number, size = 0.8): Course[] {
    const pairs = round(height / size), tall = height / pairs;
    return Array.from({ length: pairs }, (_, i) => {
      const y = from + i * tall, cut = tall * some(0.42, 0.58);
      return [{ y: y + cut / 2, h: cut / 2 }, { y: y + (cut + tall) / 2, h: (tall - cut) / 2 }];
    }).flat();
  }

  interface Face {
    readonly x: number; readonly z: number; readonly yaw: number; readonly thick: number;
    readonly list: readonly Course[];
    /** How far course k reaches to each side of the middle. */
    readonly span: (k: number) => number;
    readonly holes?: readonly Hole[]; readonly brackets?: readonly Bracket[];
    readonly length?: number; readonly plinth?: number;
    /** Share of the places for a tall stone that get one. */
    readonly tall?: number;
  }
  /** One face of a wall. In its frame s runs along it and o points out of the building. */
  function face({ x, z, yaw, thick, list, span, holes = [], brackets = [], length = 0.8, plinth = 0.12, tall = 0.7 }: Face) {
    const at = (s: number, o: number) => [x + cos(yaw) * s + sin(yaw) * o, z - sin(yaw) * s + cos(yaw) * o] as const;
    const lay = (s0: number, s1: number, { y, h }: Course, out: number) => {
      const [px, pz] = at((s0 + s1) / 2, out / 2);
      stone(px, y, pz, yaw, [(s1 - s0) / 2 - JOINT / 2, h, thick / 2 + out / 2]);
    };
    const foot = (y: number) => (y - list[0]!.y < 1.15 ? plinth : 0);
    for (let k = 0; k < list.length; k += 2) {
      const pair = [list[k]!, list[k + 1]!];
      const cuts = pair.map(({ y, h }) => {
        const cut: Cut[] = [];
        for (const w of holes) {
          if (y > w.from && y < w.to) cut.push([w.s, w.half]);
          else if (y > w.to && y - 2 * h <= w.to) cut.push([w.s, w.half + 0.3, 0.03]); // the lintel
          else if (y < w.from && y + 2 * h >= w.from) cut.push([w.s, w.half + 0.2, 0.045]); // the sill
        }
        for (const b of brackets) if (abs(b.y - y) <= h) cut.push([b.s, 0.25, b]);
        return cut;
      });
      // Tall stones go where both courses are free and leave a decent stone on each side.
      const reach = min(span(k), span(k + 1)), taken = cuts.flat();
      for (let s = -reach + some(1.3, 2.2); s < reach - 1.3; s += some(1.5, 3)) {
        const half = some(0.34, 0.56);
        if (next() > tall || taken.some(([c, w]) => abs(c - s) < w + half + 0.42) || s + half > reach - 0.7) continue;
        const y0 = pair[0]!.y - pair[0]!.h, y1 = pair[1]!.y + pair[1]!.h;
        taken.push([s, half]);
        for (const cut of cuts) cut.push([s, half]);
        lay(s - half, s + half, { y: (y0 + y1) / 2, h: (y1 - y0) / 2 }, foot(pair[1]!.y) + (next() < 0.4 ? some(0.02, 0.045) : 0.01));
      }
      pair.forEach((course, i) => {
        const edge = span(k + i), through = edge > min(span(0), span(1)) + 0.01, base = foot(course.y);
        for (const [a, b] of between(-edge, edge, cuts[i]!)) stretch(a, b, i === 1, (s, size) => {
          const corner = through && edge - abs(s) < size; // cornerstones stand out a little
          lay(s - size / 2, s + size / 2, course, base + (corner ? 0.045 : proud()));
        }, length, next);
        for (const [s, half, instead] of cuts[i]!) {
          if (typeof instead === 'number') lay(s - half, s + half, course, base + instead);
          if (typeof instead !== 'object') continue;
          const out = instead.out === false ? 0 : REACH, into = instead.in === false ? 0 : REACH, top = course.y + course.h;
          const [px, pz] = at(s, (out - into) / 2), [ox, oz] = at(s, thick / 2 + STAND), [ix, iz] = at(s, -thick / 2 - STAND);
          stone(px, course.y, pz, yaw, [half - JOINT, course.h, thick / 2 + (out + into) / 2]);
          if (out) torch(ox, top, oz, yaw);
          if (into) torch(ix, top, iz, yaw, 5);
        }
      });
    }
  }

  interface Row {
    readonly x: number; readonly z: number; readonly yaw: number; readonly s0: number; readonly s1: number; readonly y: number;
    readonly depth: number; readonly wide?: number; readonly gap?: number; readonly tall?: number;
    /** Whether the row begins and ends with a block. */
    readonly ends?: boolean;
  }
  /** Battlements: blocks of two stones and a capstone, with gaps between them. */
  function merlons({ x, z, yaw, s0, s1, y, depth, wide = 1.05, gap = 0.75, tall = 0.95, ends = true }: Row) {
    const n = max(1, round((s1 - s0 + gap) / (wide + gap))), step = (s1 - s0 - (ends ? wide : 0)) / max(1, ends ? n - 1 : n);
    const cap = tall * 0.38, h = (tall - cap) / 2;
    for (let i = 0; i < n; i++) {
      const s = ends ? s0 + wide / 2 + i * step : s0 + (i + 0.5) * step, px = x + cos(yaw) * s, pz = z - sin(yaw) * s, cut = some(-0.12, 0.12);
      for (const side of [-1, 1]) {
        const half = (wide / 2 + side * cut) / 2, o = side * (wide / 2 - half);
        stone(px + cos(yaw) * o, y + h, pz - sin(yaw) * o, yaw, [half - JOINT / 2, h, depth]);
      }
      if (next() < 0.93) stone(px, y + 2 * h + cap / 2, pz, yaw + some(-0.03, 0.03), [wide / 2 + 0.03, cap / 2, depth + 0.03]);
    }
  }

  interface Bastion {
    readonly x: number; readonly z: number; readonly wide: number; readonly from: number; readonly height: number; readonly thick: number;
    readonly holes: Sides<Hole>; readonly brackets: Sides<Bracket>;
    /** Torches on the roof. */
    readonly deck?: number; readonly length: number;
  }
  /** A square tower. */
  function bastion({ x, z, wide, from, height, thick, holes, brackets, deck = 2, length }: Bastion) {
    ground = from;
    const list = courses(from, height), top = from + height, sides = [0, 1, 2, 3] as const;
    const run = (reach: number, i: number) => ({ x: x + [0, reach, 0, -reach][i]!, z: z + [reach, 0, -reach, 0][i]!, yaw: (i * PI) / 2 });
    // At the corners the walls take turns: front and back run through in even courses.
    const span = (i: number, outer: number, t: number) => (k: number) => outer - ((k + i) & 1 ? t + JOINT : 0);
    for (const i of sides) face({ ...run((wide - thick) / 2, i), thick, list, length, span: span(i, wide / 2, thick), holes: holes[i], brackets: brackets[i] });

    // The head: long corbel stones reach out, a wider ring stands on them, then the battlements.
    const h = 0.17;
    for (const i of sides) {
      const { x: cx, z: cz, yaw } = run((wide - thick) / 2, i), edge = i & 1 ? wide / 2 - thick - JOINT : wide / 2, n = round((2 * edge) / 0.62), step = (2 * edge) / n;
      for (let k = 0; k < n; k++) {
        const s = -edge + (k + 0.5) * step, out = (k & 1) === (n & 1) || k === 0 || k === n - 1 ? 0.04 : 0.34;
        stone(cx + cos(yaw) * s + (sin(yaw) * out) / 2, top + h, cz - sin(yaw) * s + (cos(yaw) * out) / 2, yaw, [step / 2 - JOINT / 2, h, thick / 2 + out / 2]);
      }
    }
    const depth = 0.68, outer = wide / 2 + 0.28, floor = top + 2 * h, head = courses(floor, 0.74, 0.74);
    for (const i of sides) face({ ...run(outer - depth / 2, i), thick: depth, list: head, length: 0.9, plinth: 0, tall: 0, span: span(i, outer, depth) });
    for (const i of sides) {
      const reach = outer - (i & 1 ? depth + 0.42 : 0);
      merlons({ ...run(outer - 0.33, i), s0: -reach, s1: reach, y: floor + 0.74, depth: 0.29, ends: !(i & 1), wide: 1 });
    }
    // Planks across the top, resting on the inner edge of the walls.
    const inner = outer - depth - 0.03, n = round((2 * inner) / 0.5), w = (2 * inner) / n;
    for (let k = 0; k < n; k++) bodies.push({ at: [x - inner + (k + 0.5) * w, floor + 0.07, z], half: [w / 2 - 0.008, 0.07, inner], density: 0.6, friction: 0.8, bounce: 0.05, material: MATERIAL.timber, tint: next() });
    const spots = deck > 2 ? [[-1, 1], [1, 1], [1, -1], [-1, -1]] : [[-1, 1], [1, -1]];
    for (const [sx, sz] of spots) torch(x + sx! * (inner - 0.42), floor + 0.14, z + sz! * (inner - 0.42));
  }

  interface Curtain {
    readonly from: number; readonly height: number; readonly thick?: number;
    /** Half the width of a gate in the middle at a height. */
    readonly gate?: (y: number) => number;
    readonly brackets?: readonly Bracket[];
    /** Torches on the walk, by their place along the wall. */
    readonly torches?: readonly number[];
  }
  /**
   * A curtain wall between two points: two leaves of long stones, tied every second course by
   * headers through both, a walk along the top and a parapet on the outside.
   */
  function curtain([x0, z0]: readonly [number, number], [x1, z1]: readonly [number, number], { from, height, thick = 0.96, gate, brackets = [], torches = [] }: Curtain) {
    ground = from;
    const L = Math.hypot(x1 - x0, z1 - z0) / 2, yaw = Math.atan2(z0 - z1, x1 - x0), x = (x0 + x1) / 2, z = (z0 + z1) / 2, back = -thick / 2, front = thick / 2;
    const at = (s: number, o: number) => [x + cos(yaw) * s + sin(yaw) * o, z - sin(yaw) * s + cos(yaw) * o] as const;
    const lay = (s0: number, s1: number, y: number, h: number, o0: number, o1: number) => {
      const [px, pz] = at((s0 + s1) / 2, (o0 + o1) / 2), leaf = o1 - o0 < thick - 0.1 ? JOINT / 2 : 0;
      stone(px, y, pz, yaw, [(s1 - s0) / 2 - JOINT / 2, h, (o1 - o0) / 2 - leaf]);
    };
    courses(from, height).forEach(({ y, h }, k) => {
      const wide = gate ? max(gate(y - h), 0) : 0, narrow = gate ? max(gate(y + h), 0) : 0, open = wide > 0.02, cut: Cut[] = [];
      if (open) cut.push([0, narrow]);
      for (const b of brackets) if (abs(b.y - y) <= h) cut.push([b.s, 0.25, b]);
      // The lowest courses stop short of the towers' wider feet.
      const edge = L - (y - from < 1.5 ? 0.12 : 0), foot = y - from < 1.15 ? 0.1 : 0;
      for (const [a, b] of between(-edge, edge, cut)) {
        // Beside an arch each course ends in one long stone through the wall, cut to the curve.
        const arch = open && narrow < wide - 0.01, left = arch && abs(b + narrow) < 0.01, right = arch && abs(a - narrow) < 0.01;
        let s0 = a, s1 = b;
        if (left || right) {
          const size = min(b - a, some(1.15, 1.45)), [px, pz] = at(left ? b - size / 2 : a + size / 2, 0);
          stone(px, y, pz, 0, [thick / 2, h, size / 2 - JOINT / 2], { turn: archTurn(yaw, left), lean: (wide - narrow) / (2 * h) });
          if (left) s1 = b - size;
          else s0 = a + size;
          if (s1 - s0 < 0.1) continue;
        }
        const odd = (k & 2) !== 0;
        if (k & 1 || s1 - s0 < 0.7) stretch(s0, s1, odd, (s, size) => lay(s - size / 2, s + size / 2, y, h, back, front + foot + proud()), 0.62, next);
        else {
          stretch(s0, s1, odd, (s, size) => lay(s - size / 2, s + size / 2, y, h, 0, front + foot + proud()), 0.95, next);
          stretch(s0, s1, !odd, (s, size) => lay(s - size / 2, s + size / 2, y, h, back, 0), 0.95, next);
        }
      }
      for (const [s, half, instead] of cut) {
        if (instead === undefined) continue;
        const [px, pz] = at(s, REACH / 2), [tx, tz] = at(s, front + STAND);
        stone(px, y, pz, yaw, [half - JOINT, h, (thick + REACH) / 2]);
        torch(tx, y + h, tz, yaw);
      }
    });
    const top = from + height, h = 0.15, walk = top + 2 * h;
    stretch(-L, L, false, (s, size) => lay(s - size / 2, s + size / 2, top + h, h, back - 0.1, front + 0.2), 0.8, next);
    stretch(-L, L, true, (s, size) => lay(s - size / 2, s + size / 2, walk + 0.2, 0.2, front - 0.3, front + 0.17), 0.95, next);
    const [mx, mz] = at(0, front - 0.065);
    merlons({ x: mx, z: mz, yaw, s0: -L + 0.1, s1: L - 0.1, y: walk + 0.4, depth: 0.225, wide: 1.1, gap: 0.8, tall: 0.9 });
    for (const s of torches) { const [tx, tz] = at(s, -0.25); torch(tx, walk, tz, yaw); }
  }
  /** Turn a stone so that its +z face looks into the opening, upside down: it falls back as it goes down. */
  function archTurn(yaw: number, left: boolean): Quat {
    const a = (yaw + (left ? PI / 2 : -PI / 2)) / 2;
    return [sin(a), 0, cos(a), 0];
  }
  return { some, stone, torch, bastion, curtain };
}
