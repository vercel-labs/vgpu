/**
 * Set any shape on fire. Points on its surface warm in the gas of a `fire-smoke-solver`, catch, burn away and
 * char; while they burn they feed the solver, whose flames then warm their neighbours.
 *
 *   const points = fireSpreadPoints(positions, indices, 0.02);
 *   const spread = await createFireSpread(gpu, { points });
 *   const fire = await createFireSmokeSolver(gpu, { size, cell, wicks: { points: spread.wicks } });
 *   spread.ignite([0, 0.1, 0], 0.08);
 *   frame(gpu, (f) => { spread.encode(f, fire, dt); fire.encode(f, dt); });
 */
import { compute, storage, texture, type Compute, type Frame, type Gpu, type StorageBuffer, type Texture } from 'vgpu';
import spreadShader from './passes/spread.wgsl';

export type Vec3 = readonly [number, number, number];

export interface FireSpreadControls {
  /** Kelvin above the air at which a point catches. Default 330. */
  readonly ignition?: number;
  /** Seconds a point needs in a flame to take up most of its heat. Longer spreads slower. Default 0.7. */
  readonly catchTime?: number;
  /** How far a burning edge warms the surface beside it, metres. Longer creeps faster. Default 0.03. */
  readonly reach?: number;
  /** Seconds it keeps its heat once the flame has gone. Default 2.5. */
  readonly coolTime?: number;
  /** Seconds of full flame in a point. Default 14. */
  readonly burnTime?: number;
  /** How much points differ in that, 0 to 1. Default 0.6. */
  readonly variety?: number;
}
export interface FireSpreadOptions extends FireSpreadControls {
  /** `[x, y, z, strength]` per point, metres and 0 to 1. See `fireSpreadPoints`. */
  readonly points: Float32Array;
  /** The same points where they are now, for a shape that moves: the caller's buffer, rewritten each frame. */
  readonly places?: StorageBuffer;
}
/** What the points burn in: a `fire-smoke-solver`, or anything with the same three properties. */
export interface FireSpreadGas {
  readonly gas: Texture;
  readonly sampler: GPUSampler;
  readonly grid: { readonly origin: [number, number, number]; readonly cell: number; readonly size: [number, number, number]; readonly dt: number };
}
export interface FireSpread {
  /** Position and strength of every point: the solver's `wicks.points`. */
  readonly wicks: StorageBuffer;
  /**
   * One texel per point, 256 a row: heat (K), fuel left, how strongly it burns, its own number.
   * For drawing the surface. Two textures take turns: read this property again after every `encode`.
   */
  readonly state: Texture;
  readonly count: number;
  set(controls: FireSpreadControls): void;
  /** Set alight every point within `radius` metres of `center`, at the next `encode`. Up to eight a step. */
  ignite(center: Vec3, radius: number): void;
  /** Advance by `dt` seconds. Call it before the solver's own `encode`. */
  encode(frame: Frame, fire: FireSpreadGas, dt: number): void;
  /** Fresh, cold and whole again from the next `encode` on. */
  reset(): void;
  dispose(): void;
}

function fail(field: string, rule: string, got?: unknown): never {
  throw new RangeError(`fireSpread: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
}
function number(field: string, value: number, low: number, high: number): number {
  if (!Number.isFinite(value) || value < low || value > high) fail(field, `must be from ${low} to ${high}`, value);
  return value;
}
const DEFAULTS = Object.freeze({ ignition: 330, catchTime: 0.7, coolTime: 2.5, burnTime: 14, variety: 0.6, reach: 0.03 });

export function fireSpreadRules(controls: FireSpreadControls = {}) {
  const c = { ...DEFAULTS, ...controls };
  return {
    ignition: number('ignition', c.ignition, 1, 3000), catchTime: number('catchTime', c.catchTime, 1e-3, 1e6),
    coolTime: number('coolTime', c.coolTime, 1e-3, 1e6), burnTime: number('burnTime', c.burnTime, 1e-3, 1e9), variety: number('variety', c.variety, 0, 1),
    reach: number('reach', c.reach, 0, 1e6),
  };
}

/**
 * Even points over a triangle mesh, about `spacing` metres apart: `[x, y, z, 1]` each. Keep the spacing at or
 * under a cell of the solver. The same input gives the same points. Pass an array as `triangles` to also get the
 * triangle each point sits on, for carrying the points along with a mesh that moves.
 */
export function fireSpreadPoints(positions: ArrayLike<number>, indices: ArrayLike<number>, spacing: number, triangles?: number[]): Float32Array<ArrayBuffer> {
  number('spacing', spacing, 1e-6, 1e6);
  if (indices.length % 3 || indices.length === 0) fail('indices', 'must hold whole triangles', indices.length);
  const corner = (i: number): Vec3 => {
    const v = 3 * indices[i]!;
    if (!(v >= 0 && v + 2 < positions.length)) fail(`indices[${i}]`, 'points past the last vertex', indices[i]);
    return [positions[v]!, positions[v + 1]!, positions[v + 2]!];
  };
  const out: number[] = [];
  // Walk the triangles as one long ribbon of area and drop a point every spacing² of it.
  let owed = 0.5, placed = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = corner(t), b = corner(t + 1), c = corner(t + 2);
    const u = b.map((v, i) => v - a[i]!) as unknown as Vec3, w = c.map((v, i) => v - a[i]!) as unknown as Vec3;
    const area = 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
    if (!Number.isFinite(area)) fail(`indices[${t}]`, 'makes a triangle with a position that is not a number');
    owed += area / (spacing * spacing);
    for (; owed >= 1; owed--, placed++) {
      // The R2 sequence folded into the triangle: spread out, never on a grid.
      let r = (0.5 + placed * 0.7548776662466927) % 1, s = (0.5 + placed * 0.5698402909980532) % 1;
      if (r + s > 1) { r = 1 - r; s = 1 - s; }
      out.push(a[0] + r * u[0] + s * w[0], a[1] + r * u[1] + s * w[1], a[2] + r * u[2] + s * w[2], 1);
      triangles?.push(t / 3);
    }
  }
  if (out.length === 0) fail('spacing', 'is too wide for this mesh: no point fits', spacing);
  return Float32Array.from(out);
}

/** Points sorted into cubes, for finding what is near. */
function bins(points: ArrayLike<number>, width: number) {
  const key = (x: number, y: number, z: number) => (x + 4096) + 8192 * ((y + 4096) + 8192 * (z + 4096));
  const at = (v: number) => Math.min(4095, Math.max(-4096, Math.floor(v / width)));
  const map = new Map<number, number[]>();
  for (let i = 0; i < points.length / 4; i++) {
    const k = key(at(points[4 * i]!), at(points[4 * i + 1]!), at(points[4 * i + 2]!));
    const list = map.get(k);
    if (list) list.push(i); else map.set(k, [i]);
  }
  /** Calls `visit` for every point in the cubes `shell` steps away from the one holding p. */
  return (p: readonly number[], shell: number, visit: (i: number) => void) => {
    const [a, b, c] = [at(p[0]!), at(p[1]!), at(p[2]!)];
    for (let z = -shell; z <= shell; z++) for (let y = -shell; y <= shell; y++) {
      const face = Math.abs(z) === shell || Math.abs(y) === shell;
      for (let x = -shell; x <= shell; x += face || shell === 0 ? 1 : 2 * shell) map.get(key(a + x, b + y, c + z))?.forEach(visit);
    }
  };
}
/** About the distance between neighbouring points: the middle one of 64 samples. */
function pitch(points: ArrayLike<number>): number {
  const count = points.length / 4, samples = Math.min(64, count);
  let reach = 1e-6;
  for (let a = 0; a < 3; a++) {
    let low = Infinity, high = -Infinity;
    for (let i = a; i < points.length; i += 4) { low = Math.min(low, points[i]!); high = Math.max(high, points[i]!); }
    reach = Math.max(reach, high - low);
  }
  // Start as fine as if they all lay on one line, then coarser until most samples have a neighbour: this holds for
  // flat sheets and thin rods as well as for solids.
  for (let width = reach / count; width < 2 * reach; width *= 4) {
    const near = bins(points, width), found: number[] = [];
    for (let k = 0; k < samples; k++) {
      const i = Math.floor((k / samples) * count), p = [points[4 * i]!, points[4 * i + 1]!, points[4 * i + 2]!];
      let best = Infinity;
      for (let shell = 0; shell < 4 && best === Infinity; shell++) near(p, shell, (j) => {
        if (j !== i) best = Math.min(best, Math.hypot(points[4 * j]! - p[0]!, points[4 * j + 1]! - p[1]!, points[4 * j + 2]! - p[2]!));
      });
      if (best < Infinity && best > 0) found.push(best);
    }
    if (found.length > samples / 2) return found.sort((x, y) => x - y)[found.length >> 1]!;
  }
  return reach;
}

/** For every vertex, the index of its nearest point, so a shader can look up how burnt it is. */
export function fireSpreadNearest(positions: ArrayLike<number>, points: Float32Array): Uint32Array<ArrayBuffer> {
  const width = 2 * pitch(points), near = bins(points, width);
  return Uint32Array.from({ length: Math.floor(positions.length / 3) }, (_, v) => {
    const p = [positions[3 * v]!, positions[3 * v + 1]!, positions[3 * v + 2]!];
    let best = 0, distance = Infinity;
    // A point in the next shell can be no nearer than this one's width.
    for (let shell = 0; shell < 64 && distance > (shell - 1) * width; shell++) near(p, shell, (i) => {
      const d = Math.hypot(points[4 * i]! - p[0]!, points[4 * i + 1]! - p[1]!, points[4 * i + 2]! - p[2]!);
      if (d < distance) { distance = d; best = i; }
    });
    return best;
  });
}

/** Eight nearest neighbours of every point: index, then distance as the bits of a float. */
function neighbours(points: Float32Array): Uint32Array<ArrayBuffer> {
  const count = points.length / 4, width = 2 * pitch(points), near = bins(points, width);
  const links = new Uint32Array(16 * count).fill(0xffffffff), distances = new Float32Array(links.buffer);
  for (let i = 0; i < count; i++) {
    const p = [points[4 * i]!, points[4 * i + 1]!, points[4 * i + 2]!];
    const found: [number, number][] = [];
    for (let shell = 0; shell <= 3; shell++) {
      near(p, shell, (j) => {
        if (j !== i) found.push([Math.hypot(points[4 * j]! - p[0]!, points[4 * j + 1]! - p[1]!, points[4 * j + 2]! - p[2]!), j]);
      });
      // Done once eight are nearer than anything the next shell could hold.
      if (found.filter(([d]) => d <= shell * width).length >= 8) break;
    }
    found.sort((a, b) => a[0] - b[0]).slice(0, 8).forEach(([d, j], k) => { links[16 * i + 2 * k] = j; distances[16 * i + 2 * k + 1] = d; });
  }
  return links;
}

export async function createFireSpread(gpu: Gpu, options: FireSpreadOptions): Promise<FireSpread> {
  let controls: FireSpreadControls = { ...options };
  let rules = fireSpreadRules(controls);
  if (!(options.points instanceof Float32Array) || options.points.length % 4) fail('points', 'must be a Float32Array of four numbers a point');
  const count = options.points.length / 4;
  if (count < 1 || count > 256 * 8192) fail('points', 'must hold from 1 to 2097152 points', count);
  if (!options.points.every(Number.isFinite)) fail('points', 'must be finite numbers');
  if (options.places && options.places.size < 16 * count) fail('places', `must hold ${count} points of 16 bytes`, options.places.size);
  const buffers: StorageBuffer[] = [];
  const buffer = (bytes: number) => { const b = storage(gpu, bytes, 'read-write'); buffers.push(b); return b; };
  let places = options.places;
  if (!places) {
    places = buffer(16 * count);
    places.write(options.points.slice());
  }
  const links = buffer(64 * count);
  links.write(neighbours(options.points));
  const states = buffer(16 * count), wicks = buffer(16 * count);
  // Two textures take turns: neighbours are read from the last step while this one is written.
  const sheet = (label: string) => texture(gpu, { kind: '2d', size: [256, Math.ceil(count / 256)], format: 'rgba16float', usage: ['texture_binding', 'storage_binding', 'copy_src'], label });
  const sheets = [sheet('fire-spread-a'), sheet('fire-spread-b')] as const;
  let turn = 0, fresh = 1;
  let step: Compute | undefined;
  let disposed = false;
  let sparks: [number, number, number, number][] = [];
  const active = () => { if (disposed) throw new Error('fireSpread: used after dispose().'); };
  function dispose() {
    if (disposed) return;
    disposed = true;
    step?.dispose();
    for (const t of sheets) t.destroy();
    for (const b of buffers) (b as { destroy?: () => void }).destroy?.();
  }
  try {
    const kernel = step = compute(gpu, spreadShader, { label: 'fire-spread', set: { points: places, states, wicks, links } });
    await kernel.compile();
    const groups = Math.ceil(count / 64), across = Math.min(groups, 65535);
    return {
      wicks, count,
      get state() { return sheets[turn]!; },
      set(next) {
        active();
        const merged = { ...controls, ...next };
        rules = fireSpreadRules(merged);
        controls = merged;
      },
      ignite(center, radius) {
        active();
        if (!Array.isArray(center) || center.length !== 3 || !center.every(Number.isFinite)) fail('center', 'must be three finite numbers', center);
        number('radius', radius, 1e-9, 1e9);
        if (sparks.length === 8) fail('ignite', 'takes at most 8 calls a step');
        sparks.push([center[0], center[1], center[2], radius]);
      },
      encode(frame, fire, dt) {
        active();
        if (!(dt > 0 && dt <= 0.25)) fail('dt', 'must be above 0 and at most 0.25 seconds', dt);
        kernel.set({ rules: { ...rules, dt, count, sparks: sparks.length, fresh, pad0: 0, pad1: 0 }, grid: fire.grid, gas: fire.gas, samp: fire.sampler,
          before: sheets[turn]!, shown: sheets[1 - turn]!,
          sparks: Array.from({ length: 8 }, (_, i) => sparks[i] ?? [0, 0, 0, 0]) });
        sparks = [];
        fresh = 0;
        turn = 1 - turn;
        frame.computePass({ label: 'fire-spread' }, (pass) => pass.dispatch(kernel, across, Math.ceil(groups / across)));
      },
      reset() {
        active();
        fresh = 1;
        sparks = [];
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
