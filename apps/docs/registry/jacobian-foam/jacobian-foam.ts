/**
 * Jacobian foam wiring: the render targets and the one pass around `jacobian-foam.wgsl`.
 *
 * Where foam appears: J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes 2001/2004,
 * section 4.6 (https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf): the
 * surface folds where the Jacobian of `x -> x + D(x)` drops below zero. How long it stays is this
 * item's own design: an exponential fade kept in a texture.
 *
 *   J        = Jacobian of the horizontal displacement, central differences `patchSize / size` apart
 *   c        = saturate((threshold - J) / softness)
 *   foam(t + dt) = max(c, foam(t) * exp(-dt / lifetime))
 *
 * The map is a pair of `rg16float` targets, `size x size`, that repeat over the patch. The value is
 * stored in two parts (`r` a multiple of 1/1024, `g` the remainder) so a slow fade keeps its rate.
 *
 * This item accumulates over frames, so it is the exception to "time is an argument": `encode`
 * takes the seconds since its previous call, and `reset()` forgets the past.
 *
 * The experience owns the frame: this module never calls `frame()` or `frameLoop()`, never reads
 * the clock, never presents and never submits on its own. `encode` adds exactly one render pass to
 * the frame it is given.
 *
 * `jacobianFoamLaceUniform` fills the uniform of the WGSL function `jacobianFoamLace`, which wears the
 * density this map holds into foam with threads and holes. The look is this repository's own design,
 * tuned by eye; its cell noise is S. Worley, "A Cellular Texture Basis Function", SIGGRAPH 1996.
 */
import { effect, pingPong, sampler } from 'vgpu';
import type { Effect, Frame, Gpu, PingPongTargets, Target, Texture } from 'vgpu';

import accumulateShader from './passes/accumulate.wgsl';

export interface JacobianFoamOptions {
  /** A texture or target whose `rgb` is the unscaled displacement of the patch. Square, filterable, repeats. */
  displacement: Target | Texture;
  /** Side of the patch of sea the displacement covers, in metres. Above 0. */
  patchSize: number;
  /**
   * Multiplies the displacement to metres. For `fft-ocean`: `[-choppy, height, -choppy]`; the minus
   * signs matter (with the sign wrong, foam appears in the troughs). Only `[0]` and `[2]` are used.
   */
  scale: readonly [number, number, number];
  /** Side of the foam map in texels, an integer from 16 to 2048. Default 256. Cannot change after creation. */
  size?: number;
  /** Jacobian below which foam starts. Any finite number. Default 0.9. */
  threshold?: number;
  /** Jacobian range over which coverage goes from 0 to 1. Above 0. Default 0.325. */
  softness?: number;
  /** Seconds for foam to fall to 1 / e of its value. Above 0. Default 4. */
  lifetime?: number;
}

export interface JacobianFoam {
  /**
   * Adds one render pass to `frame`: the next foam map from the previous one and the displacement.
   * `deltaSeconds` is the time since the previous `encode`, finite and at least 0 (0 leaves the
   * fade out and still applies the new coverage). Call it after the displacement of this frame was
   * encoded, and read `texture` again afterwards. Throws a `RangeError` before encoding anything
   * when `deltaSeconds` is not valid.
   */
  encode(frame: Frame, deltaSeconds: number): void;
  /**
   * A bad value throws a `RangeError` and changes nothing. Never clears the map: old foam stays and
   * fades at the current `lifetime`. After a new `displacement`, `patchSize` or `scale`, call
   * `reset()` when the old foam must not show. Takes effect at the next `encode`.
   */
  set(values: Partial<Omit<JacobianFoamOptions, 'size'>>): void;
  /** Encodes nothing. The next `encode` treats the previous map as empty; `texture` keeps the old map until then. */
  reset(): void;
  /** Releases both maps and the pass. Calling it again does nothing. Call it after the frame that used it was submitted. */
  dispose(): void;
  /**
   * `rg16float`, `size x size`, repeats; foam = r + g, 0 to 1. The map written by the last
   * `encode`. It alternates between two textures: read this getter after every `encode`.
   */
  readonly texture: Target;
  /** Linear filtering, repeat in both directions. */
  readonly sampler: GPUSampler;
  readonly patchSize: number;
  readonly size: number;
}

const DEFAULT_SIZE = 256;
const DEFAULT_THRESHOLD = 0.9;
const DEFAULT_SOFTNESS = 0.325;
const DEFAULT_LIFETIME = 4;
const MIN_SIZE = 16;
const MAX_SIZE = 2048;
const FORMAT = 'rg16float' as const;

/**
 * Creates the pair of maps and compiles the pass. Resolves once the pass is compiled, so the first
 * `encode` can run inside a frame. Rejects with a `RangeError` for a wrong option.
 */
export async function createJacobianFoam(gpu: Gpu, options: JacobianFoamOptions): Promise<JacobianFoam> {
  const size = options.size ?? DEFAULT_SIZE;
  assertSize(size);
  assertDisplacement(options.displacement);
  let displacement = options.displacement;
  let patchSize = options.patchSize;
  assertPatchSize(patchSize);
  let scale = copyScale(options.scale);
  let threshold = options.threshold ?? DEFAULT_THRESHOLD;
  assertThreshold(threshold);
  let softness = options.softness ?? DEFAULT_SOFTNESS;
  assertSoftness(softness);
  let lifetime = options.lifetime ?? DEFAULT_LIFETIME;
  assertLifetime(lifetime);

  // The sampler is cached by the gpu and shared; vgpu has no release call for it.
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });

  const pair: PingPongTargets = pingPong(gpu, size, size, { format: FORMAT, label: 'jacobian-foam' });
  let accumulate: Effect | undefined;
  try {
    accumulate = effect(gpu, accumulateShader, {
      label: 'jacobian-foam-accumulate',
      set: {
        params: params(0, false),
        displacement,
        displacementSampler: samp,
        previous: pair.read,
      },
    });
    await accumulate.compile(pair.write);
  } catch (error) {
    try {
      release(accumulate, pair);
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }
  const pass = accumulate;

  /** True after `reset()` until the next `encode`, which then ignores the previous map. */
  let discardPrevious = false;
  let disposed = false;

  function params(deltaSeconds: number, discard: boolean) {
    return {
      scale: [scale[0], scale[1], scale[2]],
      patchSize,
      threshold,
      softness,
      lifetime,
      deltaSeconds,
      discardPrevious: discard ? 1 : 0,
    };
  }

  function live(where: string): void {
    if (disposed) throw new Error(`jacobian-foam: ${where} called after the item was disposed.`);
  }

  return {
    encode(frame, deltaSeconds) {
      live('encode');
      if (typeof deltaSeconds !== 'number' || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
        throw new RangeError(`jacobian-foam: deltaSeconds must be a finite number of seconds, 0 or more, got ${deltaSeconds}.`);
      }
      // A target the caller resized after `set` may no longer be square.
      assertDisplacement(displacement);
      pass.set({ params: params(deltaSeconds, discardPrevious), displacement, previous: pair.read });
      frame.pass(pair.write, pass);
      // Only after the pass was accepted: a throwing `frame.pass` leaves the pair as it was.
      pair.swap();
      discardPrevious = false;
    },
    set(values) {
      live('set');
      // Validate everything before applying anything, so a bad value changes nothing.
      if ('size' in values && (values as { size?: unknown }).size !== undefined && (values as { size?: unknown }).size !== size) {
        throw new RangeError(`jacobian-foam: size cannot be changed after creation (it is ${size}).`);
      }
      if (values.displacement !== undefined) assertDisplacement(values.displacement);
      if (values.patchSize !== undefined) assertPatchSize(values.patchSize);
      const nextScale = values.scale === undefined ? undefined : copyScale(values.scale);
      if (values.threshold !== undefined) assertThreshold(values.threshold);
      if (values.softness !== undefined) assertSoftness(values.softness);
      if (values.lifetime !== undefined) assertLifetime(values.lifetime);
      // vgpu rejects a displacement it cannot bind (for example a format that cannot be filtered)
      // here, before any of our own state changes.
      if (values.displacement !== undefined) pass.set({ displacement: values.displacement });
      if (values.displacement !== undefined) displacement = values.displacement;
      if (values.patchSize !== undefined) patchSize = values.patchSize;
      if (nextScale !== undefined) scale = nextScale;
      if (values.threshold !== undefined) threshold = values.threshold;
      if (values.softness !== undefined) softness = values.softness;
      if (values.lifetime !== undefined) lifetime = values.lifetime;
    },
    reset() {
      live('reset');
      discardPrevious = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      release(pass, pair);
    },
    get texture() {
      live('texture');
      // `read` is the half written by the last `encode`: it is swapped right after each pass.
      // Before the first `encode` it is a texture nothing has drawn into, which reads as 0.
      return pair.read;
    },
    sampler: samp,
    get patchSize() {
      return patchSize;
    },
    size,
  };
}

/** Options of `jacobianFoamLaceUniform`; every one is optional. */
export interface JacobianFoamLaceOptions {
  /** Direction the wind blows towards, world [x, z]; normalised for you. Not [0, 0]. Default [cos 18deg, sin 18deg]. */
  windDirection: readonly [number, number];
  /** Metres across one cell of the lace. Above 0. Default 0.8. */
  cellSize: number;
  /** How many times longer a cell is along the wind than across it. 1 or more. Default 1.8. */
  stretch: number;
  /** Half-width of the erosion edge, in density units: a point needing density `n` goes from none to full over `n ± softness`. Above 0. Default 0.09. */
  softness: number;
}

/** The value for a uniform of type `JacobianFoamLace` (see `jacobian-foam.wgsl`). */
export interface JacobianFoamLaceValue {
  windDirection: [number, number];
  cellSize: number;
  stretch: number;
  softness: number;
  _pad0: number;
  _pad1: number;
  _pad2: number;
}

const LACE_WIND: readonly [number, number] = [Math.cos(Math.PI / 10), Math.sin(Math.PI / 10)];
const LACE_CELL_SIZE = 0.8;
const LACE_STRETCH = 1.8;
const LACE_SOFTNESS = 0.09;

/**
 * The value `set()` accepts for a uniform of type `JacobianFoamLace`: what `jacobianFoamLace` needs to
 * wear a foam density into lace. Defaults are the look of the `realistic-ocean` example. Throws a
 * `RangeError` (`jacobian-foam: ...`) for a zero wind, a non-finite number, `cellSize` or `softness`
 * not above 0, or `stretch` below 1.
 */
export function jacobianFoamLaceUniform(options: Partial<JacobianFoamLaceOptions> = {}): JacobianFoamLaceValue {
  // Only `undefined` selects the default: a `null` is a mistake and is reported below.
  const wind = options.windDirection === undefined ? LACE_WIND : options.windDirection;
  const cellSize = options.cellSize === undefined ? LACE_CELL_SIZE : options.cellSize;
  const stretch = options.stretch === undefined ? LACE_STRETCH : options.stretch;
  const softness = options.softness === undefined ? LACE_SOFTNESS : options.softness;
  const array = wind as ArrayLike<unknown> | null | undefined;
  if (
    array === null ||
    typeof array !== 'object' ||
    array.length !== 2 ||
    typeof array[0] !== 'number' ||
    typeof array[1] !== 'number' ||
    !Number.isFinite(array[0]) ||
    !Number.isFinite(array[1])
  ) {
    throw new RangeError(`jacobian-foam: windDirection must be two finite numbers [x, z], got ${describe(wind)}.`);
  }
  const length = Math.hypot(wind[0], wind[1]);
  if (!(length > 0) || !Number.isFinite(length)) {
    throw new RangeError(`jacobian-foam: windDirection must not be zero, got ${describe(wind)}.`);
  }
  if (!isFiniteNumber(cellSize) || cellSize <= 0) {
    throw new RangeError(`jacobian-foam: cellSize must be a finite number of metres above 0, got ${cellSize}.`);
  }
  if (!isFiniteNumber(stretch) || stretch < 1) {
    throw new RangeError(`jacobian-foam: stretch must be a finite number of at least 1, got ${stretch}.`);
  }
  if (!isFiniteNumber(softness) || softness <= 0) {
    throw new RangeError(`jacobian-foam: softness must be a finite number above 0, got ${softness}.`);
  }
  return {
    windDirection: [wind[0] / length, wind[1] / length],
    cellSize,
    stretch,
    softness,
    _pad0: 0,
    _pad1: 0,
    _pad2: 0,
  };
}

/** The effect first (it holds bindings to the maps), then both maps. */
function release(accumulate: Effect | undefined, pair: PingPongTargets): void {
  accumulate?.dispose();
  // `read` and `write` are the two halves, in either order.
  for (const half of [pair.read, pair.write]) {
    // The public `Target` type has no destroy; offscreen targets implement it, and it also
    // notifies anything still bound to them. Fall back to the textures for any other Target.
    const destroyable = half as Target & { destroy?: () => void };
    if (destroyable.destroy) destroyable.destroy();
    else for (const texture of half.colors) texture.destroy();
  }
}

function copyScale(value: readonly [number, number, number]): [number, number, number] {
  const array = value as ArrayLike<unknown> | null | undefined;
  if (
    array === null ||
    typeof array !== 'object' ||
    array.length !== 3 ||
    !Array.from(array as ArrayLike<unknown>).every((component) => typeof component === 'number' && Number.isFinite(component))
  ) {
    throw new RangeError(`jacobian-foam: scale must be three finite numbers [sx, sy, sz], got ${describe(value)}.`);
  }
  return [value[0], value[1], value[2]];
}

function assertDisplacement(value: Target | Texture): void {
  const dimensions = (value as { size?: ArrayLike<number> } | null | undefined)?.size;
  if (!dimensions || typeof dimensions.length !== 'number' || dimensions.length < 2) {
    throw new RangeError('jacobian-foam: displacement must be a texture or a target.');
  }
  if (!Number.isInteger(dimensions[0]) || dimensions[0]! < 1 || dimensions[0] !== dimensions[1]) {
    throw new RangeError(`jacobian-foam: displacement must be square, got ${dimensions[0]} x ${dimensions[1]}.`);
  }
}

function assertSize(value: number): void {
  if (!Number.isInteger(value) || value < MIN_SIZE || value > MAX_SIZE) {
    throw new RangeError(`jacobian-foam: size must be an integer from ${MIN_SIZE} to ${MAX_SIZE}, got ${value}.`);
  }
}

function assertPatchSize(value: number): void {
  if (!isFiniteNumber(value) || value <= 0) {
    throw new RangeError(`jacobian-foam: patchSize must be a finite number above 0, got ${value}.`);
  }
}

function assertThreshold(value: number): void {
  if (!isFiniteNumber(value)) throw new RangeError(`jacobian-foam: threshold must be a finite number, got ${value}.`);
}

function assertSoftness(value: number): void {
  if (!isFiniteNumber(value) || value <= 0) {
    throw new RangeError(`jacobian-foam: softness must be a finite number above 0, got ${value}.`);
  }
}

function assertLifetime(value: number): void {
  if (!isFiniteNumber(value) || value <= 0) {
    throw new RangeError(`jacobian-foam: lifetime must be a finite number of seconds above 0, got ${value}.`);
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function describe(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
