import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import type { MisMesh, MisPart } from '../../mis-path-tracer/instances';
import { misSection as soften, misSheet, misSlab, misTube, misTurned } from '../../mis-path-tracer/shapes';

type Point = [number, number, number];
type Finish = Pick<MisPart, 'color' | 'roughness' | 'metal'> & Partial<Pick<MisPart, 'maps' | 'brushed'>>;
/** Layers in the order scene.ts paints them. */
export const color = { concrete: 0, awning: 1, boards: 2 } as const;
export const detail = { concrete: 0, concreteRelief: 1, boards: 2 } as const;

/** One unit is about four metres. The wheel turns around z. */
export const centre: Point = [0, 3.02, 0];
export const radius = 2.4;
export const cabins = 16;
const TAU = 2 * Math.PI,
  quarter = Math.PI / 2;
const at = (position: Point, rotation: Point = [0, 0, 0], scale: number | Point = 1) =>
  composeMatrix({ position, rotation, scale }, new Float32Array(16));
const times = (a: Float32Array, b: Float32Array) => multiplyMatrices(a, b, new Float32Array(16));

const white: Finish = { color: [0.72, 0.7, 0.66], roughness: 0.36, metal: 0 };
const steel: Finish = { color: [0.62, 0.62, 0.64], roughness: 0.32, metal: 1 };
const navy: Finish = { color: [0.018, 0.035, 0.085], roughness: 0.3, metal: 0 };
const brass: Finish = { color: [0.88, 0.62, 0.28], roughness: 0.24, metal: 1 };
const enamels: Finish[] = [
  { color: [0.55, 0.03, 0.022], roughness: 0.22, metal: 0 },
  { color: [0.78, 0.68, 0.5], roughness: 0.24, metal: 0 },
  { color: [0.02, 0.2, 0.21], roughness: 0.22, metal: 0 },
  { color: [0.72, 0.31, 0.03], roughness: 0.24, metal: 0 },
];
const warm = [19, 10.6, 4.4],
  amber = [21, 8.2, 1.3],
  pink = [22, 1.9, 7.5],
  blue = [1.3, 9.4, 22],
  gold = [22, 13.6, 5.6];

export type Group = 'wheel' | 'cabin' | undefined;
export interface Item extends MisPart {
  name: string;
  group: Group;
  /** Which cabin a part hangs in. */
  cabin?: number;
}
/** A bulb, and where it comes in the running patterns of its string. */
export interface Bulb {
  id: number;
  emission: readonly number[];
  /** Position along its string, from 0 to 1, and which string. */
  along: number;
  string: number;
  kind: 'rim' | 'spoke' | 'steady';
}

export function buildModel() {
  const meshes: MisMesh[] = [];
  const parts: Item[] = [];
  const bulbs: Bulb[] = [];
  const known = new Map<string, number>();
  function mesh(key: string, make: () => MisMesh) {
    let id = known.get(key);
    if (id === undefined) {
      id = meshes.push(make()) - 1;
      known.set(key, id);
    }
    return id;
  }
  function part(name: string, id: number, world: Float32Array, finish: Finish, group?: Group, cabin?: number) {
    return parts.push({ name, mesh: id, world, group, cabin, ...finish }) - 1;
  }
  const globe = mesh('bulb', () =>
    misTurned(Array.from({ length: 7 }, (_, i) => [Math.sin((i * Math.PI) / 6), -Math.cos((i * Math.PI) / 6)]), 10),
  );
  function bulb(position: Point, size: number, emission: readonly number[], where: Omit<Bulb, 'id' | 'emission'>, group?: Group, cabin?: number) {
    const id = parts.push({ name: 'bulb', mesh: globe, world: at(position, [0, 0, 0], size), group, cabin, color: [1, 1, 1], roughness: 0.4, metal: 0, emission }) - 1;
    bulbs.push({ id, emission, ...where });
  }
  /** A straight rod between two points. */
  const rod = mesh('rod', () => misTurned([[1, 0], [1, 1]], 10));
  function strut(name: string, a: Point, b: Point, thick: number, finish: Finish, group?: Group) {
    const d: Point = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const length = Math.hypot(...d);
    const y = d.map((v) => v / length) as Point;
    const ref: Point = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const x: Point = [ref[1] * y[2] - ref[2] * y[1], ref[2] * y[0] - ref[0] * y[2], ref[0] * y[1] - ref[1] * y[0]];
    const l = Math.hypot(...x);
    for (let k = 0; k < 3; k++) x[k] = x[k]! / l;
    const z: Point = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return part(name, rod, Float32Array.of(...x.map((v) => v * thick), 0, ...d, 0, ...z.map((v) => v * thick), 0, ...a, 1), finish, group);
  }
  function hoop(name: string, r: number, thick: number, finish: Finish, world: Float32Array, group?: Group, sides = 128) {
    const id = mesh(`hoop ${r} ${thick}`, () =>
      misTurned(Array.from({ length: 9 }, (_, i) => [r + thick * Math.sin((i * TAU) / 8), -thick * Math.cos((i * TAU) / 8)]), sides),
    );
    part(name, id, world, finish, group);
  }

  part('ground', mesh('ground', () => misSheet(120, 120, 9)), at([-1.7, 0, 3.4]), {
    color: [1, 1, 1],
    roughness: 1,
    metal: 0,
    maps: { color: color.concrete, finish: detail.concrete, relief: detail.concreteRelief },
  });

  // The wheel, in its own frame: hub at the origin, two faces of rims and spokes.
  const face = 0.27;
  const polar = (r: number, a: number, z: number): Point => [r * Math.cos(a), r * Math.sin(a), z];
  part('hub', mesh('hub', () => misTurned(soften([[0, -0.44], [0.17, -0.44], [0.17, -0.3], [0.1, -0.26], [0.1, 0.26], [0.17, 0.3], [0.17, 0.44], [0, 0.44]], 0.02), 48)), at([0, 0, 0], [quarter, 0, 0]), brass, 'wheel');
  for (const side of [-1, 1]) {
    const z = side * face;
    for (const [r, thick] of [[radius, 0.024], [radius * 0.64, 0.017], [radius * 0.27, 0.017]] as const)
      hoop('rim', r, thick, white, at([0, 0, z], [quarter, 0, 0]), 'wheel');
    for (let s = 0; s < cabins; s++) {
      const a = ((s + 0.5) * TAU) / cabins;
      strut('spoke', polar(0.12, a, z), polar(radius, a, z), 0.013, white, 'wheel');
      // Braces zigzag between the two larger rims.
      strut('brace', polar(radius * 0.64, a, z), polar(radius, a + TAU / cabins / 2, z), 0.008, white, 'wheel');
      strut('brace', polar(radius * 0.64, a, z), polar(radius, a - TAU / cabins / 2, z), 0.008, white, 'wheel');
      for (let i = 0; i < 7; i++) {
        const along = i / 6;
        bulb(polar(radius * (0.31 + 0.62 * along), a, z + side * 0.036), 0.028, s % 2 ? pink : blue, { along, string: s, kind: 'spoke' }, 'wheel');
      }
    }
    for (let i = 0; i < 72; i++) {
      const along = i / 72;
      bulb(polar(radius, along * TAU, z + side * 0.044), 0.03, warm, { along, string: 0, kind: 'rim' }, 'wheel');
    }
    for (let i = 0; i < 24; i++) bulb(polar(radius * 0.27, (i * TAU) / 24, z + side * 0.036), 0.024, gold, { along: i / 24, string: 1, kind: 'rim' }, 'wheel');
  }
  for (let s = 0; s < cabins; s++) {
    const a = (s * TAU) / cabins;
    strut('axle', polar(radius, a, -face), polar(radius, a, face), 0.018, steel, 'wheel');
    const b = a + TAU / cabins / 2;
    strut('tie', polar(radius * 0.64, b, -face), polar(radius * 0.64, b, face), 0.012, white, 'wheel');
  }

  // Cabins hang from their axles, in a frame with the axle at the origin.
  const roof = mesh('roof', () => misTurned(soften([[0.232, -0.185], [0.24, -0.165], [0.19, -0.115], [0.06, -0.075], [0, -0.07]], 0.02), 40));
  const tub = mesh('tub', () => misTurned(soften([[0, -0.62], [0.13, -0.615], [0.195, -0.55], [0.212, -0.42], [0.2, -0.418], [0.182, -0.54], [0, -0.575]], 0.02), 40));
  for (let c = 0; c < cabins; c++) {
    const paint = enamels[c % enamels.length]!;
    part('hanger', mesh('hanger', () => misTurned(soften([[0.03, -0.09], [0.03, 0.035], [0, 0.04]], 0.01), 20)), at([0, 0, 0]), steel, 'cabin', c);
    part('roof', roof, at([0, 0, 0]), paint, 'cabin', c);
    part('tub', tub, at([0, 0, 0]), paint, 'cabin', c);
    part('trim', mesh('trim', () => misTurned(Array.from({ length: 9 }, (_, i) => [0.207 + 0.011 * Math.sin((i * TAU) / 8), -0.418 - 0.011 * Math.cos((i * TAU) / 8)]), 40)), at([0, 0, 0]), brass, 'cabin', c);
    for (let k = 0; k < 4; k++)
      part('post', mesh('post', () => misTurned([[0.009, -0.42], [0.009, -0.16]], 8)), at([0.19 * Math.cos((k + 0.5) * quarter), 0, 0.19 * Math.sin((k + 0.5) * quarter)]), brass, 'cabin', c);
    bulb([0, -0.225, 0], 0.042, [26, 15, 6.6], { along: c / cabins, string: 2, kind: 'steady' }, 'cabin', c);
  }

  // Legs on both sides, tied together, with bulbs up the outside.
  for (const side of [-1, 1]) {
    const top: Point = [0, centre[1], side * 0.46];
    const feet = [-1.38, 1.38].map((x): Point => [x, 0, side * 0.98]);
    part('bearing', mesh('bearing', () => misTurned(soften([[0, 0], [0.2, 0], [0.2, 0.07], [0.12, 0.11], [0, 0.11]], 0.015), 48)), at([0, centre[1], side * 0.44], [side * quarter, 0, 0]), brass);
    const along = (foot: Point, t: number): Point => [0, 1, 2].map((k) => top[k]! + (foot[k]! - top[k]!) * t) as Point;
    feet.forEach((foot, f) => {
      strut('leg', top, foot, 0.048, navy);
      part('shoe', mesh('shoe', () => misSlab([0.34, 0.09, 0.3], 0.05, 0.02)), at([foot[0], 0, foot[2]]), navy);
      for (let i = 0; i < 15; i++) {
        const p = along(foot, 0.08 + (0.88 * i) / 14);
        bulb([p[0], p[1], p[2] + side * 0.058], 0.027, amber, { along: i / 15, string: 3 + f, kind: 'steady' });
      }
    });
    for (const t of [0.42, 0.74]) strut('crossbar', along(feet[0]!, t), along(feet[1]!, t), 0.026, navy);
  }

  // A boarded platform with a lit edge and a rail.
  part('platform', mesh('platform', () => misTurned(soften([[1.86, 0], [1.86, 0.1], [1.8, 0.13], [1.76, 0.13]], 0.012), 96)), at([0, 0, 0]), navy);
  const deck = mesh('deck', () => {
    const disc = misTurned([[1.765, 0.129], [0, 0.129]], 96);
    for (let i = 0; i < disc.positions.length / 3; i++) disc.uvs.set([disc.positions[3 * i]! / 1.7, disc.positions[3 * i + 2]! / 1.7], 2 * i);
    return disc;
  });
  part('boards', deck, at([0, 0, 0]), { color: [1, 1, 1], roughness: 0.8, metal: 0, maps: { color: color.boards, finish: detail.boards } });
  for (let i = 0; i < 44; i++) {
    const a = (i * TAU) / 44;
    bulb([1.875 * Math.cos(a), 0.062, 1.875 * Math.sin(a)], 0.026, amber, { along: i / 44, string: 5, kind: 'steady' });
  }
  // The rail leaves a way in at the front.
  for (let i = 0; i <= 30; i++) {
    const a = quarter + 0.32 + ((TAU - 0.64) * i) / 30;
    const p: Point = [1.7 * Math.cos(a), 0.13, 1.7 * Math.sin(a)];
    strut('rail post', p, [p[0], 0.4, p[2]], 0.011, white);
  }
  for (const y of [0.27, 0.4])
    part('rail', mesh('rail', () => misTube(Array.from({ length: 31 }, (_, i): Point => {
      const a = quarter + 0.32 + ((TAU - 0.64) * i) / 30;
      return [1.7 * Math.cos(a), 0, 1.7 * Math.sin(a)];
    }), 0.013, { sides: 10, steps: 3 })), at([0, y, 0]), white);

  // The ticket booth.
  const booth = (m: Float32Array) => times(at([2.95, 0, 1.55], [0, -0.42, 0]), m);
  part('booth', mesh('booth', () => misSlab([0.78, 0.92, 0.66], 0.1, 0.02)), booth(at([0, 0, 0])), enamels[2]!);
  part('booth base', mesh('booth base', () => misSlab([0.86, 0.1, 0.74], 0.12, 0.015)), booth(at([0, 0, 0])), white);
  part('counter', mesh('counter', () => misSlab([0.6, 0.035, 0.16], 0.03, 0.01)), booth(at([0, 0.42, 0.35])), brass);
  part('frame', mesh('frame', () => misSlab([0.54, 0.4, 0.03], 0.02, 0.008)), booth(at([0, 0.44, 0.33])), white);
  part('awning', mesh('booth roof', () => misTurned(soften([[0.66, 0], [0.67, 0.03], [0.42, 0.2], [0.1, 0.42], [0, 0.44]], 0.02), 96, 12)), booth(at([0, 0.93, 0])), { color: [1, 1, 1], roughness: 0.55, metal: 0, maps: { color: color.awning } });
  part('finial', mesh('finial', () => misTurned(soften([[0.02, 0], [0.02, 0.05], [0.05, 0.09], [0.04, 0.14], [0, 0.16]], 0.02), 24)), booth(at([0, 1.35, 0])), brass);
  {
    const id = parts.push({ name: 'window', mesh: mesh('window', () => misSlab([0.46, 0.32, 0.012], 0.01, 0.004)), world: booth(at([0, 0.48, 0.343])), group: undefined, color: [1, 1, 1], roughness: 0.4, metal: 0, emission: [5.2, 3, 1.25] }) - 1;
    bulbs.push({ id, emission: [5.2, 3, 1.25], along: 0, string: 6, kind: 'steady' });
  }
  for (let i = 0; i < 22; i++) {
    const a = (i * TAU) / 22;
    const p = booth(at([0.665 * Math.cos(a), 0.915, 0.665 * Math.sin(a)]));
    bulb([p[12]!, p[13]!, p[14]!], 0.026, gold, { along: i / 22, string: 7, kind: 'rim' });
  }

  // Lampposts around the square with strings of bulbs from one to the next.
  const posts: Point[] = [[-3.7, 1.95, 2.5], [-4.4, 2.1, -1.5], [-1.6, 2.2, -3.6], [2.4, 2.2, -3.5], [4.7, 2.1, -0.7]];
  for (const [x, height, z] of posts) {
    part('lamppost', mesh('lamppost', () => misTurned(soften([[0.11, 0], [0.11, 0.06], [0.05, 0.12], [0.03, 0.2], [0.024, 1]], 0.012), 20)), at([x, 0, z], [0, 0, 0], [1, height, 1]), navy);
    bulb([x, height + 0.06, z], 0.085, [13, 8, 3.8], { along: 0, string: 8, kind: 'steady' });
  }
  posts.slice(1).forEach((to, s) => {
    const from = posts[s]!;
    const sag = (t: number): Point => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 0.62 * 4 * t * (1 - t) - 0.04, from[2] + (to[2] - from[2]) * t];
    part('wire', mesh(`wire ${s}`, () => misTube(Array.from({ length: 13 }, (_, i) => sag(i / 12)), 0.006, { sides: 6, steps: 2 })), at([0, 0, 0]), navy);
    for (let i = 1; i < 17; i++) {
      const p = sag(i / 17);
      bulb([p[0], p[1] - 0.035, p[2]], 0.031, [warm, pink, gold, blue][i % 4]!, { along: i / 17, string: 9 + s, kind: 'steady' });
    }
  });
  // Tents and trees around the square, mostly outlines against the last light.
  const canvas = mesh('tent', () => misTurned(soften([[1, 0], [1.02, 0.46], [1.1, 0.5], [0.62, 0.78], [0.06, 1.32], [0, 1.34]], 0.04), 12, 12));
  // Tall cypresses, a little ragged.
  const crowns = [0, 1, 2].map((kind) =>
    mesh(`crown ${kind}`, () => {
      const shape = misTurned(soften([[0.04, 0], [0.04, 0.12], [0.2, 0.18], [0.27, 0.6], [0.24, 1.15], [0.14, 1.65], [0, 2.02]], 0.16, 6), 18);
      const p = shape.positions;
      for (let i = 0; i < p.length; i += 3) {
        const a = Math.atan2(p[i + 2]!, p[i]!);
        const ragged = 1 + 0.13 * Math.sin(3 * a + 9 * p[i + 1]! + kind) + 0.09 * Math.sin(7 * a - 17 * p[i + 1]! + 2 * kind);
        p[i] = p[i]! * ragged;
        p[i + 2] = p[i + 2]! * ragged;
      }
      return shape;
    }),
  );
  for (let i = 0; i < 34; i++) {
    const a = -quarter + (i - 16.5) * 0.105;
    const wander = Math.sin(i * 12.9898) * 0.5 + 0.5,
      other = Math.sin(i * 78.233) * 0.5 + 0.5;
    const r = 11.5 + 6 * wander;
    const [x, z] = [r * Math.cos(a) * 1.25, r * Math.sin(a) * 0.8 - 1];
    if (i % 3 === 0) {
      const size = 1.5 + 0.7 * other;
      part('tent', canvas, at([x, 0, z], [0, other * 3, 0], [size, size, size]), { color: [1, 1, 1], roughness: 0.75, metal: 0, maps: { color: color.awning } });
      bulb([x, size * 1.4, z], 0.07, i % 2 ? gold : pink, { along: 0, string: 20, kind: 'steady' });
      for (let k = 0; k < 7; k++) {
        const b = quarter + (k - 3) * 0.36;
        bulb([x + size * 1.13 * Math.cos(b), size * 0.5, z + size * 1.13 * Math.sin(b)], 0.036, warm, { along: 0, string: 20, kind: 'steady' });
      }
    } else part('tree', crowns[i % 3]!, at([x, -0.1, z], [0.03 * (other - 0.5), wander * 6, 0.05 * (wander - 0.5)], [1.5 + 0.7 * other, 1.35 + 0.95 * wander, 1.5 + 0.7 * other]), { color: [0.018, 0.034, 0.02], roughness: 0.95, metal: 0 });
  }
  return { meshes, parts, bulbs };
}
