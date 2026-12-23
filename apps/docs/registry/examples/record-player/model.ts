import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import type { MisMesh, MisPart } from '../../mis-path-tracer/instances';
import {
  misDisc as disc,
  misOutline as outline,
  misSection as soften,
  misSheet as sheet,
  misSlab as slab,
  misTube as tube,
  misTurned as turned,
} from '../../mis-path-tracer/shapes';

type Point = [number, number, number];
/** Layers in the order textures.ts paints them. */
export const color = { walnut: 0, label: 1, sleeve: 2, strobe: 3, plaster: 4 } as const;
export const detail = {
  walnut: 0,
  walnutRelief: 1,
  vinyl: 2,
  vinylRelief: 3,
  spun: 4,
  plasterRelief: 5,
  card: 6,
} as const;

/** One unit is ten centimetres. The record turns around `spindle`, the arm around `pivot`. */
export const plinthTop = 0.92;
export const spindle: Point = [-0.42, plinthTop + 0.05, -0.02];
export const pivot: Point = [1.72, plinthTop + 0.6, -1.02];
export const recordTop = 0.273;
/** From the pivot to the needle. */
export const reach = 2.53;
/** Straight ahead of the scene toward the sun, on the floor plan. */
export const sunward = (() => {
  const l = Math.hypot(-0.78, -0.62);
  return [-0.78 / l, -0.62 / l] as const;
})();

const at = (position: Point, rotation: Point = [0, 0, 0], scale: number | Point = 1) =>
  composeMatrix({ position, rotation, scale }, new Float32Array(16));
const quarter = Math.PI / 2;

type Finish = Pick<MisPart, 'color' | 'roughness' | 'metal'> & Partial<Pick<MisPart, 'maps' | 'brushed' | 'emission' | 'grain'>>;
const walnut: Finish = {
  color: [1, 1, 1],
  roughness: 0.42,
  metal: 0,
  maps: { color: color.walnut, finish: detail.walnut, relief: detail.walnutRelief },
};
const aluminium: Finish = { color: [0.86, 0.855, 0.84], roughness: 0.34, metal: 1, brushed: 0.86, maps: { finish: detail.spun } };
const polished: Finish = { color: [0.9, 0.89, 0.87], roughness: 0.12, metal: 1 };
const black: Finish = { color: [0.018, 0.018, 0.02], roughness: 0.4, metal: 0, grain: { size: 0.009, slope: 0.014 } };
const rubber: Finish = { color: [0.02, 0.02, 0.021], roughness: 0.8, metal: 0 };
const lacquer: Finish = { color: [0.009, 0.009, 0.01], roughness: 0.16, metal: 0 };
const vinyl: Finish = {
  color: [0.009, 0.009, 0.01],
  roughness: 0.42,
  metal: 0,
  brushed: 0.97,
  maps: { finish: detail.vinyl, relief: detail.vinylRelief },
};
const orange: Finish = { color: [0.72, 0.13, 0.02], roughness: 0.3, metal: 0 };
const paper = (layer: number): Finish => ({ color: [1, 1, 1], roughness: 0.7, metal: 0, maps: { color: layer, finish: detail.card } });

export type Group = 'record' | 'platter' | 'arm' | 'room' | undefined;
export interface Item extends MisPart {
  name: string;
  group: Group;
}

export function buildModel() {
  const meshes: MisMesh[] = [];
  const parts: Item[] = [];
  const known = new Map<string, number>();
  function mesh(key: string, make: () => MisMesh) {
    let id = known.get(key);
    if (id === undefined) {
      id = meshes.push(make()) - 1;
      known.set(key, id);
    }
    return id;
  }
  /** Moving parts are placed relative to their own axis; scene.ts puts that axis in the world. */
  function part(name: string, id: number, world: Float32Array, finish: Finish, group?: Group) {
    parts.push({ name, mesh: id, world, group, ...finish });
  }
  const table = mesh('table', () => sheet(108, 108, 9));
  part('plaster table', table, at([0, 0, 0]), {
    color: [1, 1, 1],
    roughness: 0.82,
    metal: 0,
    maps: { color: color.plaster, relief: detail.plasterRelief },
  });

  // The plinth on four turned feet.
  part('walnut plinth', mesh('plinth', () => slab([4.7, 0.62, 3.75], 0.26, 0.035, 0.2)), at([0, 0.3, 0]), walnut);
  const foot = mesh('foot', () => turned(soften([[0, 0.07], [0.27, 0.07], [0.27, 0.3], [0.2, 0.3]], 0.02), 64));
  const pad = mesh('pad', () => turned(soften([[0, 0], [0.24, 0], [0.24, 0.08], [0.2, 0.08]], 0.02), 48));
  for (const x of [-1.95, 1.95])
    for (const z of [-1.48, 1.48]) {
      part('foot', foot, at([x, 0, z]), aluminium);
      part('foot pad', pad, at([x, 0, z]), rubber);
    }

  // Platter, mat, record. All sit on the spindle.
  part(
    'platter',
    mesh('platter', () => turned(soften([[1.2, 0], [1.5, 0], [1.556, 0.03], [1.556, 0.19], [1.53, 0.215], [1.505, 0.222], [1.5, 0.21], [0, 0.21]], 0.012), 160)),
    at([0, 0, 0]),
    aluminium,
    'platter',
  );
  part('strobe ring', mesh('strobe', () => turned([[1.5585, 0.04], [1.5585, 0.178]], 160, 40)), at([0, 0, 0]), {
    color: [1, 1, 1],
    roughness: 0.3,
    metal: 0.85,
    maps: { color: color.strobe },
  }, 'platter');
  part('platter well', mesh('well', () => turned(soften([[0, 0], [1.66, 0], [1.66, 0.012], [1.6, 0.012]], 0.004), 128)), at([spindle[0], plinthTop - 0.001, spindle[2]]), lacquer);
  part('mat', mesh('mat', () => turned(soften([[1.46, 0.205], [1.49, 0.21], [1.49, 0.228], [0, 0.228]], 0.008), 96)), at([0, 0, 0]), { ...rubber, grain: { size: 0.02, slope: 0.12 } }, 'platter');
  const grooves = mesh('grooves', () => turned([[1.462, 0], [0.525, 0]], 192));
  const edge = mesh('edge', () => turned(soften([[1.4, -0.03], [1.49, -0.022], [1.505, -0.012], [1.495, 0.0035], [1.46, 0.0015], [1.44, -0.002]], 0.006), 192));
  const land = mesh('land', () => turned(soften([[0.53, -0.002], [0.515, 0.005], [0.03, 0.005]], 0.006), 96));
  const label = mesh('label', () => disc(0.5, 128));
  function record(y: number, world: (m: Float32Array) => Float32Array, group: Group) {
    part('grooves', grooves, world(at([0, y, 0])), vinyl, group);
    part('record edge', edge, world(at([0, y, 0])), lacquer, group);
    part('record land', land, world(at([0, y, 0])), lacquer, group);
    part('label', label, world(at([0.004, y + 0.0056, 0])), paper(color.label), group);
  }
  record(recordTop - 0.012, (m) => m, 'record');
  part('spindle', mesh('spindle', () => turned(soften([[0.036, 0], [0.036, 0.1], [0.022, 0.125], [0, 0.13]], 0.012), 32)), at([spindle[0], spindle[1] + recordTop - 0.02, spindle[2]]), polished);

  // Tonearm. Its own frame has the pivot at the origin and the arm along +z.
  const deck = plinthTop;
  part('arm base', mesh('arm base', () => turned(soften([[0, 0], [0.47, 0], [0.47, 0.045], [0.43, 0.075], [0, 0.075]], 0.014), 96)), at([pivot[0], deck, pivot[2]]), aluminium);
  part('arm collar', mesh('arm collar', () => turned(soften([[0.33, 0], [0.33, 0.13], [0.29, 0.16], [0, 0.16]], 0.016), 80)), at([pivot[0], deck + 0.07, pivot[2]]), black);
  part('arm post', mesh('arm post', () => turned(soften([[0.13, 0], [0.13, 0.3], [0, 0.3]], 0.012), 48)), at([pivot[0], deck + 0.2, pivot[2]]), polished);
  part('gimbal', mesh('gimbal', () => slab([0.3, 0.26, 0.2], 0.05, 0.018)), at([0, -0.13, 0]), black, 'arm');
  const cap = mesh('cap', () => turned(soften([[0.075, 0], [0.075, 0.035], [0.05, 0.05], [0, 0.05]], 0.01), 40));
  part('bearing', cap, at([0.148, 0, 0], [0, 0, -quarter]), polished, 'arm');
  part('bearing', cap, at([-0.148, 0, 0], [0, 0, quarter]), polished, 'arm');
  part(
    'arm tube',
    mesh('arm tube', () => tube([[0, 0, -0.62], [0, 0, 0], [0, -0.03, 0.5], [-0.085, -0.075, 1.02], [0.03, -0.125, 1.56], [0.165, -0.165, 1.98], [0.172, -0.178, 2.12]], 0.036)),
    at([0, 0, 0]),
    polished,
    'arm',
  );
  part('counterweight', mesh('counterweight', () => turned(soften([[0, 0], [0.19, 0], [0.19, 0.2], [0.165, 0.22], [0.165, 0.27], [0, 0.27]], 0.014), 80)), at([0, 0, -0.34], [-quarter, 0, 0]), aluminium, 'arm');
  part('weight dial', mesh('weight dial', () => turned(soften([[0, 0], [0.175, 0], [0.175, 0.05], [0, 0.05]], 0.01), 64)), at([0, 0, -0.285], [-quarter, 0, 0]), black, 'arm');
  const turn = -0.4;
  const shell = (x: number, y: number, z: number, m?: Float32Array) =>
    multiplyMatrices(at([0, -0.275, reach], [0, turn, 0]), m ?? at([x, y, z]), new Float32Array(16));
  part('collar', mesh('collar', () => turned(soften([[0, 0], [0.052, 0], [0.052, 0.09], [0, 0.09]], 0.01), 32)), shell(0, 0, 0, at([0, 0.1, -0.44], [quarter, 0, 0])), polished, 'arm');
  part('headshell', mesh('headshell', () => slab([0.21, 0.034, 0.44], 0.05, 0.012)), shell(0, 0.112, -0.17), black, 'arm');
  part('finger lift', mesh('finger lift', () => tube([[0.09, 0, 0], [0.17, 0.005, 0.02], [0.24, 0.05, 0.05]], 0.011, { sides: 10 })), shell(0, 0.128, -0.02), polished, 'arm');
  part('cartridge', mesh('cartridge', () => slab([0.165, 0.075, 0.27], 0.02, 0.012)), shell(0, 0.034, -0.12), orange, 'arm');
  part('needle', mesh('needle', () => turned(soften([[0, 0], [0.004, 0.006], [0.018, 0.042], [0, 0.042]], 0.002), 12)), shell(0, 0, 0), polished, 'arm');
  // Where the arm rests while nothing plays.
  part('rest', mesh('rest', () => turned(soften([[0.09, 0], [0.09, 0.02], [0.034, 0.035], [0.034, 0.34], [0, 0.34]], 0.008), 32)), at([pivot[0] + 0.085, deck, pivot[2] + 1.72]), polished);
  part('rest clip', mesh('rest clip', () => slab([0.17, 0.05, 0.09], 0.02, 0.012)), at([pivot[0] + 0.085, deck + 0.355, pivot[2] + 1.72]), black);

  // Controls along the front.
  const knob = mesh('knob', () => turned(soften([[0.2, 0], [0.2, 0.02], [0.165, 0.03], [0.16, 0.19], [0.145, 0.205], [0, 0.205]], 0.01), 72));
  part('power', knob, at([-1.98, deck, 1.48]), aluminium);
  const key = mesh('key', () => slab([0.36, 0.045, 0.17], 0.03, 0.012));
  part('33', key, at([-1.4, deck, 1.52]), aluminium);
  part('45', key, at([-0.98, deck, 1.52]), black);
  part('pitch slot', mesh('slot', () => slab([0.075, 0.008, 1.15], 0.035, 0.003)), at([2.1, deck, 0.86]), lacquer);
  part('pitch', mesh('pitch', () => slab([0.2, 0.085, 0.11], 0.025, 0.014)), at([2.1, deck + 0.004, 0.72]), aluminium);
  const pod: Point = [-1.86, deck, 1.0];
  const toward = Math.atan2(spindle[0] - pod[0], spindle[2] - pod[2]);
  part('strobe lamp', mesh('pod', () => turned(soften([[0.135, 0], [0.135, 0.27], [0.1, 0.31], [0, 0.31]], 0.016), 64)), at(pod), black);
  part('strobe glow', mesh('lens', () => slab([0.1, 0.075, 0.03], 0.012, 0.006)), at([pod[0] + 0.125 * Math.sin(toward), deck + 0.105, pod[2] + 0.125 * Math.cos(toward)], [0, toward, 0]), {
    color: [1, 1, 1],
    roughness: 0.5,
    metal: 0,
    emission: [38, 4.6, 0.5],
  });
  part('45 adapter', mesh('adapter', () => turned(soften([[0.035, 0], [0.19, 0], [0.19, 0.035], [0.12, 0.05], [0.035, 0.05]], 0.008), 64)), at([-2.02, deck, -1.5]), aluminium);

  // The sleeve, with a second record halfway out.
  const lying = (m: Float32Array) => multiplyMatrices(at([-4.15, 0, 1.35], [0, 0.24, 0]), m, new Float32Array(16));
  part('sleeve', mesh('sleeve', () => slab([3.14, 0.045, 3.14], 0.012, 0.012)), lying(at([0, 0, 0])), { color: [0.55, 0.47, 0.35], roughness: 0.75, metal: 0 });
  part('sleeve art', mesh('art', () => sheet(3.11, 3.11)), lying(at([0, 0.0455, 0])), paper(color.sleeve));
  record(0.032, (m) => lying(multiplyMatrices(at([0.35, 0, -0.95]), m, new Float32Array(16))), undefined);

  // Out of frame: a wall with a window in it, and a plant on the sill. They shape the sunlight.
  const wall: Finish = { color: [0.66, 0.6, 0.52], roughness: 0.9, metal: 0 };
  const block = mesh('block', () => slab([1, 1, 1], 0.004, 0.002));
  const facing = Math.atan2(-sunward[0], -sunward[1]);
  const placed = (x: number, y: number, distance: number, m: Float32Array) =>
    multiplyMatrices(at([sunward[0] * distance, 0, sunward[1] * distance], [0, facing, 0]), multiplyMatrices(at([x, y, 0]), m, new Float32Array(16)), new Float32Array(16));
  const [middle, width, low, high] = [0.1, 8.2, 6.3, 13.4];
  for (const [x, y, w, h, thick] of [
    [middle - width / 2 - 9, 11, 18, 22, 0.5],
    [middle + width / 2 + 9, 11, 18, 22, 0.5],
    [middle, low / 2, width, low, 0.5],
    [middle, (high + 22) / 2, width, 22 - high, 0.5],
    [middle, (low + high) / 2, 0.2, high - low, 0.16],
    [middle, low + (high - low) * 0.34, width, 0.16, 0.16],
    [middle, low + (high - low) * 0.67, width, 0.16, 0.16],
  ] as const)
    part('window', block, placed(x, y - h / 2, 11, at([0, 0, 0], [0, 0, 0], [w, h, thick])), wall, 'room');
  const leaf = mesh('leaf', () =>
    outline([[0, 0], [0.13, 0.1], [0.21, 0.3], [0.2, 0.55], [0.12, 0.8], [0, 1.02], [-0.11, 0.8], [-0.19, 0.55], [-0.2, 0.3], [-0.12, 0.1]]),
  );
  const green: Finish = { color: [0.05, 0.11, 0.03], roughness: 0.6, metal: 0 };
  for (let stem = 0; stem < 6; stem++)
    for (let i = 0; i < 8; i++) {
      const t = (i + 1) / 8;
      const lean = [-1.25, -0.72, -0.3, 0.12, 0.5, -1.75][stem]!;
      const side = i % 2 ? 1 : -1;
      const x = 3.2 + lean * 3.4 * t * t + 0.12 * stem,
        y = 6.2 + (5.6 - 0.45 * stem) * t - 1.1 * t * t;
      part('leaf', leaf, placed(x, y, 9.7 - 0.12 * stem, at([0, 0, 0], [0.5 * side, 0.6 * Math.sin(i * 2.4 + stem), -side * (0.75 + 0.35 * Math.sin(i * 1.7 + stem)) - lean * t], 0.95 + 0.45 * Math.sin(i * 1.3 + 2 * stem) ** 2)), green, 'room');
    }
  return { meshes, parts };
}
