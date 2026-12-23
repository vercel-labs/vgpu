// The plan: a keep, four corner towers, a gatehouse with a pointed arch and curtain walls you could
// walk along, on a walled terrace with a broad stair. Towers and walls stand 11 cm apart. Bodies
// within 4 cm count as touching, so each one sleeps, wakes and falls by itself, and a hit only costs
// what it reaches.
import { MATERIAL, PINE, random, spin, type Body, type Quat, type Vec3 } from './bodies';
import { between, createMason, stretch, type Bracket, type Hole } from './masonry';

export interface Castle {
  readonly bodies: readonly Body[];
  /** The stones and planks are `bodies[first]` to `bodies[first + stones - 1]`, then come the torches and the pines. */
  readonly first: number;
  readonly stones: number;
  readonly torches: number;
  /** Tufts of grass: position and size, four numbers each. They are only for looks. */
  readonly tufts: Float32Array<ArrayBuffer>;
}

export const TUFTS = 3600;
/** Steel balls to throw. They wait far below the ground, asleep. */
export const BALL_RADIUS = 1.35;
export const BALLS: readonly Body[] = [0, 1, 2, 3, 4, 5].map((i) => ({
  at: [6 * i, -60, 0], half: [BALL_RADIUS, BALL_RADIUS, BALL_RADIUS], radius: BALL_RADIUS, density: 7.5, friction: 0.5, bounce: 0.08, asleep: true, material: MATERIAL.ball,
}));
const { atan2, cos, exp, hypot, max, min, PI, sin, SQRT1_2, sqrt } = Math;
/** The terrace: metres above the ground, and an octagon that fits in a box with its corners cut. */
const T = 3, WIDE = 20, DEEP = 18.6, CUT_X = 14.4, CUT_Z = 13;
const GAP = 0.11, SIDE = 14.6, FRONT = 11.4, BACK = -12;

export function createCastle(seed = 5): Castle {
  const next = random(seed), stones: Body[] = [], fires: Body[] = [], pines: Body[] = [];
  const bodies: Body[] = [{ at: [0, -1, 0], half: [400, 1, 400], density: 0, friction: 1.2, material: MATERIAL.ground }];
  const { some, stone, torch, bastion, curtain } = createMason(stones, fires, next);
  const fixed = (at: Vec3, half: Vec3, material: number, more?: Partial<Body>) => bodies.push({ at, half, density: 0, friction: 1, material, tint: next(), ...more });

  fixed([0, T / 2, 0], [WIDE, T / 2, CUT_Z], MATERIAL.grass);
  fixed([0, T / 2, 0], [CUT_X, T / 2, DEEP], MATERIAL.grass);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const inset = 2.2 * SQRT1_2, half = hypot(WIDE - CUT_X, DEEP - CUT_Z) / 2;
    fixed([sx * ((WIDE + CUT_X) / 2 - inset), T / 2 - 0.004, sz * ((DEEP + CUT_Z) / 2 - inset)], [half, T / 2 - 0.004, 2.2], MATERIAL.grass, { turn: spin(atan2(sx, sz)) });
  }

  // Around it a retaining wall of big loose blocks, with a gap for the stair and a pier at each corner.
  const corners8 = [[CUT_X, DEEP], [WIDE, CUT_Z], [WIDE, -CUT_Z], [CUT_X, -DEEP], [-CUT_X, -DEEP], [-WIDE, -CUT_Z], [-WIDE, CUT_Z], [-CUT_X, DEEP]] as const;
  corners8.forEach(([x0, z0], i) => {
    const [x1, z1] = corners8[(i + 1) % 8]!, l = hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l, yaw = atan2(-uz, ux);
    for (let k = 0; k < 3; k++) {
      const h = k === 2 ? 0.56 : 0.5, y = k + h;
      for (const [a, b] of between(1.05, l - 1.05, i === 7 ? [[l / 2, 4.2]] : [])) stretch(a, b, k === 1, (s, size) => {
        const d = some(0.36, 0.48), split = k < 2 && next() < 0.3;
        for (const [y2, h2] of split ? [[y - h / 2, h / 2], [y + h / 2, h / 2]] as const : [[y, h]] as const) stone(x0 + ux * s - uz * (d + 0.03), y2, z0 + uz * s + ux * (d + 0.03), yaw, [size / 2 - 0.004, h2, d]);
      }, 1.75, next);
    }
    const out = 1 + 0.68 / hypot(x0, z0); // just clear of the terrace
    for (let k = 0; k < 3; k++) stone(x0 * out, k * 1.12 + 0.56, z0 * out, atan2(x0, z0) + some(-0.03, 0.03), [0.7 - 0.03 * k, 0.56, 0.62 - 0.03 * k]);
  });

  // The stair, its two stepped side walls, and a paved way through the gate.
  const rise = T / 10, tread = 0.62;
  for (let i = 1; i < 10; i++) for (const x of [-2, 0, 2]) fixed([x, (T - i * rise) / 2, DEEP + tread * (i - 0.5)], [0.995, (T - i * rise) / 2, tread / 2], MATERIAL.stone);
  for (const side of [-1, 1]) for (let j = 0; j < 5; j++) {
    const z = DEEP + 0.62 + j * 1.2, n = max(1, Math.round((T + 0.5 - (rise / tread) * (j * 1.2 + 0.6)) / 0.56));
    for (let k = 0; k < n; k++) stone(side * 3.56, 0.28 + k * 0.56, z, some(-0.03, 0.03), [0.5, 0.28, 0.59]);
    if (j === 0 || j === 4) torch(side * 3.56, n * 0.56, z); // two at the top of the stair, two at its foot
  }
  for (let z = DEEP - 0.7; z > 3.4; z -= 1.12) {
    const edges = [-2.2, some(-1.3, -0.7), some(0.6, 1.3), 2.2] as const;
    for (const k of [0, 1, 2] as const) fixed([(edges[k] + edges[k + 1]!) / 2, T - 0.12 + 0.02 * next(), z], [(edges[k + 1]! - edges[k]) / 2 - 0.03, 0.15, 0.53], MATERIAL.slab);
  }

  // Boulders sunk into the ground, and pines. A pine is one loose body standing on its trunk.
  for (const [x, z, size] of [[-17.5, 21.5, 1.3], [-15.2, 22.4, 0.8], [-8.4, 21.6, 1.1], [-22.6, 9, 1.4], [-22.4, -7, 1.1], [10.2, 21.4, 1.2], [12.2, 22.8, 0.7], [18.6, 19.4, 1.4], [23, 4.5, 1.2], [22.6, -11, 1.5], [6.6, 25.6, 0.7], [-6, 25.2, 0.8]] as const) {
    const a = next() * 6.3, t = some(0.12, 0.4), u = some(-0.3, 0.3), l = 2 * hypot(1, t, u);
    const q = [(t * cos(a)) / l, sin(a / 2) * 0.9, u / l, cos(a / 2) * 0.9] as const, n = hypot(...q);
    fixed([x, size * 0.22, z], [size * some(0.8, 1.2), size * some(0.6, 0.8), size * some(0.8, 1.1)], MATERIAL.stone, { bevel: size * 0.34, turn: q.map((v) => v / n) as unknown as Quat, tint: next() + 3 });
  }
  const pine = (y: number) => ([x, z, tall]: readonly [number, number, number]) => {
    pines.push({ at: [x, y + tall / 2, z], turn: spin(next() * 6.3), half: PINE.map((h) => h * tall) as unknown as Vec3, density: 0.22, friction: 0.9, material: MATERIAL.pine, tint: next() });
  };
  ([[-9.6, 16.3, 7.4], [-12.4, 15.4, 5.2], [-7.4, 17.3, 3.8], [9.8, 16.4, 6.2], [12.6, 15.8, 4.4], [-18.5, 2.6, 5.8], [-18.6, -4.4, 4.6], [18.6, 1.6, 5.4], [18.5, -5.6, 6.4], [-9.4, 5.2, 8.6], [-10.6, 1.6, 6], [8.8, 4.2, 7.6], [9.6, -7.4, 8.4], [-9.8, -8.2, 7]] as const).forEach(pine(T));
  ([[-21.8, 15.6, 8.4], [-24.4, 11.4, 6.2], [-19.4, 20.2, 5.4], [21.6, 16.2, 9.2], [24.8, 12.4, 6.6], [19.2, 23, 5.2], [-25.2, -3.6, 7.8], [25.6, -4, 8.6], [23.6, -14.6, 7], [-22.8, -16, 8.8], [-12.6, 24.6, 6.4], [14.4, 25.4, 6.8]] as const).forEach(pine(0));

  // The keep. Windows alternate with brackets, whose torches light the wall outside and the room behind.
  const windows = (spots: readonly number[], rows: readonly number[], half = 0.24, tall = 1.25): Hole[] => rows.flatMap((y) => spots.map((s) => ({ s, half, from: T + y, to: T + y + tall })));
  const lit = (...list: readonly (readonly [s: number, y: number])[]): Bracket[] => list.map(([s, y]) => ({ s, y: T + y }));
  const keep = { x: -0.8, z: -2.6 };
  bastion({ ...keep, wide: 8.8, from: T, height: 23.2, thick: 0.78, deck: 4, length: 0.82,
    holes: [windows([-1.9, 1.9], [4.6, 10.2, 15.8, 20.2]), windows([0, 2.2], [6.6, 12.4, 18.2]), windows([-1.9, 1.9], [4.6, 10.2, 15.8]), windows([-1.6, 1.6], [6.6, 12.4, 18.2])],
    brackets: [
      lit([-3.1, 8.6], [3.1, 8.6], [0, 13.6], [0, 18.6]),
      [...lit([-2.4, 9.6], [-2, 15.6]), { s: 2.6, y: T + 4.4, out: false }],
      lit([0, 9.6], [0, 15.4]),
      [...lit([0, 9.6], [2.6, 15.6]), { s: -2.6, y: T + 4.4, out: false }],
    ] });

  // Four corner towers of different heights. Torches are on the outward faces; walls join the other two.
  const towers = [{ x: -SIDE, z: FRONT - 0.6, height: 12.4 }, { x: SIDE, z: FRONT - 0.6, height: 11.2 }, { x: SIDE, z: BACK, height: 13.6 }, { x: -SIDE, z: BACK, height: 15.6 }];
  for (const tower of towers) {
    const hole = windows([0], [3.2, 7.4, 11.4].filter((y) => y + 2.6 < tower.height), 0.22, 1.15), right = tower.x > 0, front = tower.z > 0;
    const fire = (outward: boolean, s: number) => (outward ? lit([s, 5.4], ...(tower.height > 12 ? [[-s, 9.8] as const] : [])) : []);
    bastion({ ...tower, wide: 5.2, from: T, thick: 0.68, length: 0.72, holes: [hole, hole, hole, hole],
      brackets: [fire(front, right ? 1.4 : -1.4), fire(right, front ? -1.4 : 1.4), fire(!front, right ? -1.4 : 1.4), fire(!right, front ? 1.4 : -1.4)] });
  }

  // The gatehouse: two towers and between them a wall with a pointed arch.
  const gate = { x: 4.9, z: FRONT + 1.5, wide: 4.4 }, upper = windows([0], [7.2], 0.2, 1.1), lower = windows([0], [3.4], 0.2, 1.1);
  for (const side of [-1, 1]) bastion({ x: side * gate.x, z: gate.z, wide: gate.wide, from: T, height: 10.2, thick: 0.66, length: 0.7,
    holes: [[...lower, ...upper], upper, lower, upper],
    brackets: [lit([-1.25, 5.4], [1.25, 5.4]), side < 0 ? lit([-1.25, 3]) : [], [], side > 0 ? lit([1.25, 3]) : []] });
  const inner = gate.x - gate.wide / 2 - GAP, half = 1.5, spring = T + 2.3, height = 2.5, R = (half ** 2 + height ** 2) / (2 * half);
  // Two arcs that meet in a point.
  const arch = (y: number) => (y <= spring ? half : y >= spring + height ? 0 : max(0, half - R + sqrt(R * R - (y - spring) ** 2)));
  curtain([-inner, gate.z - 0.4], [inner, gate.z - 0.4], { from: T, height: 8, thick: 1.3, gate: arch, torches: [-1.6, 1.6] });

  // Curtain walls from tower to tower.
  const reach = 2.6 + GAP, wall = { from: T, height: 6.4 }, a = SIDE - reach, b = gate.x + gate.wide / 2 + GAP, flank = { ...wall, brackets: lit([-4.4, 3.6], [4.4, 3.6]), torches: [-6, 6] };
  curtain([-a, FRONT], [-b, FRONT], { ...wall, brackets: lit([0, 3.4]) });
  curtain([b, FRONT], [a, FRONT], { ...wall, brackets: lit([0, 3.4]) });
  curtain([SIDE, FRONT - 0.6 - reach], [SIDE, BACK + reach], flank);
  curtain([-SIDE, BACK + reach], [-SIDE, FRONT - 0.6 - reach], flank);
  curtain([a, BACK], [-a, BACK], { ...wall, brackets: lit([-6, 3.6], [6, 3.6]), torches: [-8, 0, 8] });

  // Grass grows thick along the walls and the terrace's edge, and thin in the open.
  const built = [[keep.x, keep.z, 4.6, 4.6], ...towers.map((t) => [t.x, t.z, 2.8, 2.8]), [-gate.x, gate.z, 2.4, 2.4], [gate.x, gate.z, 2.4, 2.4], [0, gate.z, 3, 0.9], [0, FRONT, 12, 0.7], [0, BACK, 12, 0.7], [-SIDE, -1, 0.7, 10], [SIDE, -1, 0.7, 10], [0, 11, 2.4, 7.8], [0, DEEP + 3, 4.3, 3.6]] as unknown as readonly (readonly [number, number, number, number])[];
  const tufts = new Float32Array(TUFTS * 4);
  for (let tries = 0, count = 0; count < TUFTS && tries < 60_000; tries++) {
    const angle = next() * 2 * PI, r = 31 * sqrt(next()), x = r * cos(angle), z = r * sin(angle), ax = Math.abs(x), az = Math.abs(z);
    const open = min(...built.map(([cx, cz, hx, hz]) => max(Math.abs(x - cx) - hx, Math.abs(z - cz) - hz))); // metres to the nearest wall
    const edge = min(WIDE - ax, DEEP - az, (WIDE + CUT_Z - ax - az) * SQRT1_2); // and to the terrace's edge, negative outside
    if (open < 0.12 || (edge < 0.06 && edge > -1.35)) continue;
    const thick = max(exp(-open / 0.5), edge > 0 ? exp(-edge / 0.6) : exp((edge + 1.35) / 0.8), r < 27 ? 0.1 : 0.03);
    if (next() < thick) tufts.set([x, edge > 0 ? T : 0, z, some(0.6, 1.25)], 4 * count++);
  }

  if (fires.length > 128) throw new RangeError('castle: light.wgsl has room for 128 torches');
  const first = bodies.length;
  bodies.push(...stones, ...fires, ...pines);
  return { bodies, first, stones: stones.length, torches: fires.length, tufts };
}
