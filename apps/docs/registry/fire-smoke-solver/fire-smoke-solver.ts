/**
 * Fire and smoke in a box of air: gas that burns, heats up, rises, swirls and leaves smoke behind.
 *
 *   const fire = await createFireSmokeSolver(gpu, {
 *     size: [96, 144, 96], cell: 0.0125, origin: [-0.6, 0, -0.6],
 *     emitters: [{ center: [0, 0.05, 0], radius: [0.18, 0.05, 0.18], fuel: 6 }],
 *   });
 *   frameLoop(gpu, (frame) => {
 *     fire.encode(frame, dt);          // seconds since the last call
 *     // then read fire.gas (temperature, smoke, fuel, flame) as a texture_3d in your own shader
 *   });
 */
import { compute, sampler, storage, texture, type Compute, type Frame, type Gpu, type StorageBuffer, type Texture } from 'vgpu';
import clearShader from './passes/clear.wgsl';
import traceShader from './passes/trace.wgsl';
import correctShader from './passes/correct.wgsl';
import reactShader from './passes/react.wgsl';
import forceShader from './passes/force.wgsl';
import divergenceShader from './passes/divergence.wgsl';
import smoothShader from './passes/smooth.wgsl';
import restrictShader from './passes/restrict.wgsl';
import prolongShader from './passes/prolong.wgsl';
import projectShader from './passes/project.wgsl';
import openShader from './passes/open.wgsl';
import wicksShader from './passes/wicks.wgsl';

export type Vec3 = readonly [number, number, number];
export type FireSmokeSide = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';

export interface FireSmokeEmitter {
  /** Middle of the ellipsoid that emits, metres. */
  readonly center: Vec3;
  /** Its half-width along each axis, metres. */
  readonly radius: Vec3;
  /** Share of the radius over which the edge fades, 0 to 1. Default 0.4. */
  readonly softness?: number;
  /** Fuel added per second; a cell holds at most 1. Default 0. */
  readonly fuel?: number;
  /** Smoke added per second, before anything burns, without a limit. Default 0. */
  readonly smoke?: number;
  /** Kelvin above the surroundings the emitter heats its gas to. Fuel lights above about 350. Default 900. */
  readonly temperature?: number;
  /** Speed the emitter pushes the gas to, metres per second. Default none. */
  readonly velocity?: Vec3;
  /** How fast it gets there, per second. Default 20 with a velocity. */
  readonly push?: number;
  /** 0 emits evenly, 1 in patches that come and go. Default 0.6. */
  readonly unrest?: number;
  /** Size of those patches, metres. Default half of the largest radius. */
  readonly scale?: number;
}

/** What every wick gives off at full strength. The same units as an emitter's. */
export interface FireSmokeWickRates {
  /** Fuel added per second; a cell holds at most 1. Default 6. */
  readonly fuel?: number;
  /** Smoke added per second. Default 0. */
  readonly smoke?: number;
  /** Kelvin above the surroundings a wick heats its gas to. Default 900. */
  readonly temperature?: number;
  /** 0 gives evenly, 1 in patches that come and go. Default 0.5. */
  readonly unrest?: number;
  /** Size of those patches, metres. Default six cells. */
  readonly scale?: number;
}

/** Points that burn: a surface, a wire, a swarm. Space them a cell apart or closer and they act as one flame. */
export interface FireSmokeWicks extends FireSmokeWickRates {
  /** `array<vec4f>`: position in metres, then strength from 0 to 1. Write it whenever the points move or change. */
  readonly points: StorageBuffer;
  /** How many of them to use. Default all that fit in the buffer. */
  readonly count?: number;
}

export interface FireSmokeGasOptions {
  /** Metres per second squared. Default 9.81. */
  readonly gravity?: number;
  /** Temperature of the surroundings, kelvin. Default 293. */
  readonly ambient?: number;
  /** How much a full cell of smoke weighs down, as a share of gravity. Default 0.02. */
  readonly smokeWeight?: number;
  /** Extra curl for detail the grid blurs away, 0 to about 1. Default 0.35. */
  readonly swirl?: number;
  /** Speed of the air outside, metres per second: what comes in through the open sides brings it. Default still. */
  readonly wind?: Vec3;
  /** Fuel burnt per second where it has air. Default 9. */
  readonly burnRate?: number;
  /** Kelvin gained by burning one full cell of fuel. Default 2200. */
  readonly heat?: number;
  /** Heat lost to glowing, per second at 1000 K above the surroundings. Default 0.9. */
  readonly cooling?: number;
  /** Seconds spent fuel keeps glowing as flame. Default 0.16. */
  readonly flameLife?: number;
  /** Smoke left by one full cell of burnt fuel. Default 0.6. */
  readonly smokeYield?: number;
  /** Seconds for smoke to thin to a third. Default 6. */
  readonly smokeLife?: number;
  /** How much burning gas swells, in volumes. Default 1.5. */
  readonly expansion?: number;
  /** How much a full cell of fuel starves itself of air, 0 to 1. Default 0.85. */
  readonly mixing?: number;
}

export interface FireSmokeSolverOptions {
  /** Cells along x, y and z: 16 to 256, each a multiple of 8. */
  readonly size: Vec3;
  /** Width of a cell, metres. */
  readonly cell: number;
  /** Lowest corner of the box, metres. Default the box stands on y = 0, centred on x and z. */
  readonly origin?: Vec3;
  /** Sides no gas passes. The others are open air. Default the floor, `['-y']`. */
  readonly closed?: readonly FireSmokeSide[];
  /** A 3D texture of `size` whose red channel is above one half inside solids. The gas flows round them. */
  readonly solid?: Texture;
  readonly emitters?: readonly FireSmokeEmitter[];
  readonly wicks?: FireSmokeWicks;
  readonly gas?: FireSmokeGasOptions;
  /** Passes over the stack of pressure grids per step, 1 to 8. Default 2. */
  readonly cycles?: number;
}

export interface FireSmokeSolver {
  /** One texel per cell: temperature above the surroundings (K), smoke, fuel, flame. */
  readonly gas: Texture;
  /** Speeds on the faces of the cells, m/s; read them with `fireSmokeVelocityUv`. */
  readonly velocity: Texture;
  /** Linear, clamped to the edge. */
  readonly sampler: GPUSampler;
  /** The value of a `FireSmokeGrid` uniform. */
  readonly grid: FireSmokeGridValue;
  set(values: { readonly emitters?: readonly FireSmokeEmitter[]; readonly wicks?: FireSmokeWickRates; readonly gas?: FireSmokeGasOptions }): void;
  /** Advance by `dt` seconds, above 0 and at most 0.25. Once per frame, or more than once for smaller steps. */
  encode(frame: Frame, dt: number): void;
  /** Read the solid texture again, after the caller redrew it. */
  updateSolid(): void;
  /** Empty the box. */
  reset(): void;
  dispose(): void;
}

export interface FireSmokeGridValue { origin: [number, number, number]; cell: number; size: [number, number, number]; dt: number }

export const FIRE_SMOKE_GAS_DEFAULTS = Object.freeze({
  gravity: 9.81, ambient: 293, smokeWeight: 0.02, swirl: 0.35, wind: Object.freeze([0, 0, 0]) as Vec3,
  burnRate: 9, heat: 2200, cooling: 0.9, flameLife: 0.16, smokeYield: 0.6, smokeLife: 6, expansion: 1.5, mixing: 0.85,
});
const MAX_EMITTERS = 16;
const SIDES: readonly FireSmokeSide[] = ['-x', '+x', '-y', '+y', '-z', '+z'];

function fail(field: string, rule: string, got?: unknown): never {
  throw new RangeError(`fireSmokeSolver: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
}
function number(field: string, value: unknown, low = -Infinity, high = Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) {
    fail(field, low === -Infinity ? 'must be a finite number' : `must be from ${low} to ${high}`, value);
  }
  return value as number;
}
function vector(field: string, value: unknown, low?: number): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) fail(field, 'must be three numbers', value);
  return (value as unknown[]).map((v, i) => number(`${field}[${i}]`, v, low)) as [number, number, number];
}

export function fireSmokeGasValue(options: FireSmokeGasOptions = {}) {
  const g = { ...FIRE_SMOKE_GAS_DEFAULTS, ...options };
  return {
    gravity: number('gas.gravity', g.gravity), ambient: number('gas.ambient', g.ambient, 1, 1e4),
    smokeWeight: number('gas.smokeWeight', g.smokeWeight), swirl: number('gas.swirl', g.swirl, 0, 10),
    wind: vector('gas.wind', g.wind), windRate: 3,
    burnRate: number('gas.burnRate', g.burnRate, 0, 1e3), heat: number('gas.heat', g.heat, 0, 1e4),
    cooling: number('gas.cooling', g.cooling, 0, 1e3), flameLife: number('gas.flameLife', g.flameLife, 1e-3, 1e3),
    smokeYield: number('gas.smokeYield', g.smokeYield, 0, 100), smokeLife: number('gas.smokeLife', g.smokeLife, 1e-3, 1e6),
    expansion: number('gas.expansion', g.expansion, 0, 20), mixing: number('gas.mixing', g.mixing, 0, 1),
  };
}

function emitterValue(e: FireSmokeEmitter, i: number) {
  const at = `emitters[${i}]`;
  const radius = vector(`${at}.radius`, e.radius, 1e-6);
  return {
    center: vector(`${at}.center`, e.center), softness: number(`${at}.softness`, e.softness ?? 0.4, 0, 1),
    radius, unrest: number(`${at}.unrest`, e.unrest ?? 0.6, 0, 1),
    velocity: vector(`${at}.velocity`, e.velocity ?? [0, 0, 0]),
    push: number(`${at}.push`, e.push ?? (e.velocity ? 20 : 0), 0, 1e4),
    fuel: number(`${at}.fuel`, e.fuel ?? 0, 0, 1e4), smoke: number(`${at}.smoke`, e.smoke ?? 0, 0, 1e4),
    temperature: number(`${at}.temperature`, e.temperature ?? 900, 0, 3000),
    scale: number(`${at}.scale`, e.scale ?? 0.5 * Math.max(...radius), 1e-6, 1e6),
  };
}
function wickValue(w: FireSmokeWickRates, cell: number) {
  return {
    fuel: number('wicks.fuel', w.fuel ?? 6, 0, 1e4), smoke: number('wicks.smoke', w.smoke ?? 0, 0, 1e4),
    temperature: number('wicks.temperature', w.temperature ?? 900, 0, 3000), unrest: number('wicks.unrest', w.unrest ?? 0.5, 0, 1),
    scale: number('wicks.scale', w.scale ?? 6 * cell, 1e-6, 1e6),
  };
}
const NO_EMITTER = emitterValue({ center: [0, 0, 0], radius: [1, 1, 1], temperature: 0 }, 0);

export async function createFireSmokeSolver(gpu: Gpu, options: FireSmokeSolverOptions): Promise<FireSmokeSolver> {
  const size = vector('size', options.size);
  size.forEach((n, i) => {
    if (!Number.isInteger(n) || n < 16 || n > 256 || n % 8) fail(`size[${i}]`, 'must be a multiple of 8 from 16 to 256', n);
  });
  const cell = number('cell', options.cell, 1e-6, 1e6);
  const origin = vector('origin', options.origin ?? [-0.5 * size[0] * cell, 0, -0.5 * size[2] * cell]);
  const cycles = number('cycles', options.cycles ?? 2, 1, 8);
  if (!Number.isInteger(cycles)) fail('cycles', 'must be a whole number', cycles);
  let closed = 0;
  for (const side of options.closed ?? ['-y']) {
    const bit = SIDES.indexOf(side as FireSmokeSide);
    if (bit < 0) fail('closed', `must list sides from ${SIDES.join(' ')}`, side);
    closed |= 1 << bit;
  }
  if (options.solid && String(options.solid.size) !== String(size)) fail('solid', `must be a 3D texture of ${size.join(' x ')}`, options.solid.size);
  let gasUniform = fireSmokeGasValue(options.gas);
  let gasOptions = { ...options.gas };
  let emitters: ReturnType<typeof emitterValue>[] = [];
  function setEmitters(list: readonly FireSmokeEmitter[]) {
    if (list.length > MAX_EMITTERS) fail('emitters', `must be at most ${MAX_EMITTERS}`, list.length);
    emitters = list.map(emitterValue);
  }
  setEmitters(options.emitters ?? []);
  let wickOptions: FireSmokeWickRates = { ...options.wicks };
  let wicks = wickValue(wickOptions, cell);
  const wickCount = options.wicks ? options.wicks.count ?? Math.floor(options.wicks.points.size / 16) : 0;
  if (options.wicks && !(Number.isInteger(wickCount) && wickCount >= 1 && 16 * wickCount <= options.wicks.points.size)) {
    fail('wicks.count', `must be a whole number from 1 to ${Math.floor(options.wicks.points.size / 16)}`, wickCount);
  }

  const textures: Texture[] = [];
  const kernels: Compute[] = [];
  const buffers: StorageBuffer[] = [];
  let disposed = false;
  const volume = (label: string, extent: readonly number[], extra: readonly ('copy_src' | 'copy_dst')[] = []) => {
    const t = texture(gpu, { kind: '3d', size: [extent[0]!, extent[1]!, extent[2]!], format: 'rgba16float',
      usage: ['texture_binding', 'storage_binding', ...extra], label: `fire-smoke-${label}` });
    textures.push(t);
    return t;
  };
  const own = (kernel: Compute) => { kernels.push(kernel); return kernel; };
  const buffer = (count: number) => { const b = storage(gpu, 4 * count, 'read-write'); buffers.push(b); return b; };
  const destroyTexture = (t: Texture) => t.destroy();
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const k of kernels) k.dispose();
    for (const t of textures) destroyTexture(t);
    for (const b of buffers) (b as { destroy?: () => void }).destroy?.();
  }

  // Halve while every side stays whole and at least four cells.
  const levels: { size: [number, number, number]; offset: number }[] = [{ size, offset: 0 }];
  let total = size[0] * size[1] * size[2];
  for (;;) {
    const last = levels[levels.length - 1]!.size;
    if (last.some((n) => n % 2 || n < 8)) break;
    const half = last.map((n) => n / 2) as [number, number, number];
    levels.push({ size: half, offset: total });
    total += half[0] * half[1] * half[2];
  }
  const levelValue = (i: number, colour = 0) => {
    const next = levels[Math.min(i + 1, levels.length - 1)]!;
    return { size: levels[i]!.size, offset: levels[i]!.offset, coarse: next.size, coarseOffset: next.offset, closed, colour, pad0: 0, pad1: 0 };
  };

  try {
    const faces = size.map((n) => n + 1);
    const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
    const gas = volume('gas', size, ['copy_src']);
    const velocity = volume('velocity', faces, ['copy_src']);
    const gasHat = volume('gas-hat', size), gasMoved = volume('gas-moved', size);
    const velocityHat = volume('velocity-hat', faces), velocityMoved = volume('velocity-moved', faces);
    const curl = volume('curl', size);
    const cells = size[0] * size[1] * size[2];
    const pressure = buffer(total), rhs = buffer(total), open = buffer(total), wanted = buffer(cells);
    // Without wicks these stay empty and unread, but the shader still needs something bound.
    const chains = options.wicks ? faces[0]! * faces[1]! * faces[2]! : 1;
    const heads = buffer(chains), following = buffer(Math.max(1, wickCount)), points = options.wicks?.points ?? buffer(4);
    const empty = options.solid ? undefined : texture(gpu, { kind: '3d', size: [size[0], size[1], size[2]], format: 'r8unorm', usage: ['texture_binding'] });
    if (empty) textures.push(empty);

    const clear = own(compute(gpu, clearShader, { label: 'fire-smoke-clear', set: { gasOut: gas, velocityOut: velocity, pressure } }));
    const trace = own(compute(gpu, traceShader, { label: 'fire-smoke-trace', set: { velocity, gas, samp, velocityOut: velocityHat, gasOut: gasHat } }));
    const correct = own(compute(gpu, correctShader, { label: 'fire-smoke-correct', set: { velocity, gas, velocityHat, gasHat, samp, velocityOut: velocityMoved, gasOut: gasMoved } }));
    const react = own(compute(gpu, reactShader, { label: 'fire-smoke-react', set: { gas: gasMoved, velocity: velocityMoved, open, gasOut: gas, curlOut: curl, wanted, points, heads, following } }));
    const clearWicks = options.wicks && own(compute(gpu, wicksShader, { label: 'fire-smoke-wicks-clear', entry: 'clear', set: { heads } }));
    const linkWicks = options.wicks && own(compute(gpu, wicksShader, { label: 'fire-smoke-wicks', entry: 'link', set: { points, heads, following } }));
    // At most 65535 groups fit along one axis.
    const line = (n: number): [number, number] => { const g = Math.ceil(n / 64), x = Math.min(g, 65535); return [x, Math.ceil(g / x)]; };
    const force = own(compute(gpu, forceShader, { label: 'fire-smoke-force', set: { velocity: velocityMoved, gas, curl, velocityOut: velocityHat } }));
    const divergence = own(compute(gpu, divergenceShader, { label: 'fire-smoke-divergence', set: { level: levelValue(0), velocity: velocityHat, open, wanted, rhs } }));
    const project = own(compute(gpu, projectShader, { label: 'fire-smoke-project', set: { level: levelValue(0), velocity: velocityHat, open, pressure, velocityOut: velocity } }));
    const smoothers = levels.map((_, i) => [0, 1].map((colour) => own(compute(gpu, smoothShader, { label: 'fire-smoke-smooth', set: { level: levelValue(i, colour), open, rhs, pressure } }))));
    const restricts = levels.slice(1).map((_, i) => own(compute(gpu, restrictShader, { label: 'fire-smoke-restrict', set: { level: levelValue(i), open, rhs, pressure } })));
    const prolongs = levels.slice(1).map((_, i) => own(compute(gpu, prolongShader, { label: 'fire-smoke-prolong', set: { level: levelValue(i), open, pressure } })));
    const opens = levels.map((l, i) => own(compute(gpu, openShader, { label: 'fire-smoke-open', set: {
      level: { ...levelValue(Math.max(i - 1, 0), i), coarse: l.size, coarseOffset: l.offset }, solid: options.solid ?? empty!, open } })));
    await Promise.all(kernels.map((k) => k.compile()));

    const groups = (n: readonly number[]): [number, number, number] => [Math.ceil(n[0]! / 4), Math.ceil(n[1]! / 4), Math.ceil(n[2]! / 4)];
    let stale = true;
    let blank = true;
    let time = 0;
    const active = () => { if (disposed) throw new Error('fireSmokeSolver: used after dispose().'); };

    return {
      gas, velocity, sampler: samp,
      get grid(): FireSmokeGridValue { return { origin: [...origin], cell, size: [...size], dt: 0 }; },
      set(values) {
        active();
        if (values.gas) {
          const next = { ...gasOptions, ...values.gas };
          gasUniform = fireSmokeGasValue(next);
          gasOptions = next;
        }
        if (values.emitters) setEmitters(values.emitters);
        if (values.wicks) {
          const next = { ...wickOptions, ...values.wicks };
          wicks = wickValue(next, cell);
          wickOptions = next;
        }
      },
      updateSolid() { active(); stale = true; },
      reset() { active(); blank = true; },
      encode(frame, dt) {
        active();
        if (!(dt > 0 && dt <= 0.25)) fail('dt', 'must be above 0 and at most 0.25 seconds', dt);
        if (blank) {
          clear.set({ medium: gasUniform });
          time = 0;
        }
        const grid = { origin, cell, size, dt };
        const emitterSet = { count: emitters.length, time, wicks: wickCount, wickFuel: wicks.fuel,
          wickSmoke: wicks.smoke, wickTemperature: wicks.temperature, wickUnrest: wicks.unrest, wickScale: wicks.scale,
          items: Array.from({ length: MAX_EMITTERS }, (_, i) => emitters[i] ?? NO_EMITTER) };
        time += dt;
        trace.set({ grid, medium: gasUniform });
        correct.set({ grid });
        react.set({ grid, medium: gasUniform, emitters: emitterSet });
        force.set({ grid, medium: gasUniform, emitters: emitterSet });
        divergence.set({ grid });
        linkWicks?.set({ grid, count: wickCount });
        const cellGroups = groups(size), faceGroups = groups(faces);
        frame.computePass({ label: 'fire-smoke-solver' }, (pass) => {
          if (stale) levels.forEach((l, i) => pass.dispatch(opens[i]!, ...groups(l.size)));
          stale = false;
          if (blank) pass.dispatch(clear, ...faceGroups);
          blank = false;
          pass.dispatch(trace, ...faceGroups);
          pass.dispatch(correct, ...faceGroups);
          if (clearWicks && linkWicks) {
            pass.dispatch(clearWicks, ...line(chains));
            pass.dispatch(linkWicks, ...line(wickCount));
          }
          pass.dispatch(react, ...cellGroups);
          pass.dispatch(force, ...faceGroups);
          pass.dispatch(divergence, ...cellGroups);
          const smooth = (i: number, times: number, first: number) => {
            const [x, y, z] = levels[i]!.size;
            const g = groups([Math.ceil(x / 2), y, z]);
            for (let k = 0; k < times; k++) {
              pass.dispatch(smoothers[i]![first]!, ...g);
              pass.dispatch(smoothers[i]![1 - first]!, ...g);
            }
          };
          const last = levels.length - 1;
          for (let c = 0; c < cycles; c++) {
            for (let i = 0; i < last; i++) {
              smooth(i, 2, 0);
              pass.dispatch(restricts[i]!, ...groups(levels[i + 1]!.size));
            }
            smooth(last, 12, 0);
            for (let i = last - 1; i >= 0; i--) {
              pass.dispatch(prolongs[i]!, ...groups(levels[i]!.size));
              smooth(i, 2, 1);
            }
          }
          pass.dispatch(project, ...faceGroups);
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
