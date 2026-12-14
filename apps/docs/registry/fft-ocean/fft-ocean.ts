/**
 * FFT ocean wiring: the buffers and passes around the shaders in `passes/` and `fft-ocean.wgsl`.
 *
 * Source: J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes 2001/2004
 * (https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf).
 *
 * One `encode(frame, time)` puts this into the frame the experience owns:
 *
 *   compute pass   [init]      h0, h0m from the Phillips spectrum   (only when new or changed)
 *                  update      spectrum at `time`: specX, specY, specZ
 *                  fftRow      inverse FFT along x, into tmpX/Y/Z
 *                  fftCol      inverse FFT along z, into `displacement`
 *   render pass    bake        `displacement` into `texture`, a 256 x 256 rgba16float target
 *
 * The module never calls `frame()` or `frameLoop()`, never reads the clock, never presents and never
 * submits on its own: every dispatch goes through `frame.computePass` and the bake through
 * `frame.pass`. The field for a given `time` depends only on the parameters, not on earlier calls.
 *
 * `createFftOceanReader` is the one thing here that works outside the frame: it copies the field to
 * the CPU after the frame that encoded it has been submitted, so TypeScript can ask for the water
 * height at a world point. It never opens a frame and never dispatches or draws. The copy is the raw
 * 16-bit texels (`texture.color.read`); a query decodes only the texels it touches.
 */
import { compute, effect, sampler, storage, target } from 'vgpu';
import type { Compute, Effect, Frame, Gpu, StorageBuffer, Target } from 'vgpu';

import bakeShader from './passes/bake.wgsl';
import fftColShader from './passes/fft-col.wgsl';
import fftRowShader from './passes/fft-row.wgsl';
import spectrumInitShader from './passes/spectrum-init.wgsl';
import spectrumUpdateShader from './passes/spectrum-update.wgsl';

export interface FftOceanOptions {
  /** Positive water depth in metres, or Infinity for deep water (default). Affects phase only. */
  depth?: number;
  /**
   * The direction the waves travel towards, in the x-z plane (the wind blows that way). Default
   * [cos 18deg, sin 18deg]; normalized for you.
   */
  windDirection?: readonly [number, number];
  /** Wind speed in m/s. Default 24. */
  windSpeed?: number;
  /** Scale of the Phillips spectrum. Default 4. */
  amplitude?: number;
  /** Side of the square patch of sea the field covers, in metres. The field repeats. Default 265. */
  patchSize?: number;
  /**
   * The waves this field carries, as `[kMin, kMax]` in radians per metre (a wave of length L has
   * k = 2 pi / L): a cell whose |k| is outside `kMin <= |k| < kMax` has no energy. Default
   * `[0, Infinity]`, every wave the grid holds. Throws `RangeError` unless `0 <= kMin < kMax` and
   * `kMin` is finite. A band wholly above the grid (`kMin > 181 * 2 pi / patchSize`) or between two
   * rings of cells gives a flat field, with no error. A cell whose |k| is within a relative 3e-5 of an
   * edge may fall on either side.
   */
  band?: readonly [number, number];
  /**
   * Metres. Waves fade out as `exp(-|k|^2 l^2)` with `l` this value: a wave `2 pi l` long keeps
   * 37% of its energy, one half that long 2%. While it has never been given, `l` is
   * `patchSize / 2000` and follows `set({ patchSize })`; once given (finite, 0 or more) the value
   * is used until `set` gives another, and there is no way back to the default.
   */
  smallWaveCutoff?: number;
  /**
   * Integer from 0 to 4294967295 that picks the random numbers of the spectrum. Default 0. Two fields
   * with the same options and different seeds are different seas; seed 0 is, up to rounding, the
   * sea of every version before this option existed.
   */
  seed?: number;
}

export interface FftOcean {
  /**
   * Encodes one compute pass and one bake pass into `frame`, for the sea at `time` seconds.
   *
   * Call it once per instance per frame: `texture` holds the last time encoded. Time is a 32-bit
   * float in the shader, so keep it under about an hour or wrap it. If the frame is discarded
   * after `encode`, the initial spectrum it encoded is lost and is not rebuilt until a parameter
   * changes.
   */
  encode(frame: Frame, time: number): void;
  /**
   * A change takes effect at the next `encode`, which rebuilds the initial spectrum first. After a
   * new `patchSize`, set your `FftOceanSurface` uniform again: it carries the patch size.
   */
  set(values: FftOceanOptions): void;
  /**
   * Releases every buffer, kernel and the target. Calling it again does nothing. Call it only
   * after the frame that encoded this instance has been submitted.
   */
  dispose(): void;
  /** 256 x 256 rgba16float, repeats; xyz = unscaled displacement. Valid after `encode`. */
  readonly texture: Target;
  /** Linear filtering, repeat in both directions. */
  readonly sampler: GPUSampler;
  readonly patchSize: number;
  readonly resolution: 256;
}

/** The value for a uniform of type `FftOceanSurface` (see `fft-ocean.wgsl`). */
export interface FftOceanSurfaceValue {
  patchSize: number;
  heightScale: number;
  choppyScale: number;
  _pad: number;
}

export const FFT_OCEAN_RESOLUTION = 256 as const;

const DEFAULT_WIND_ANGLE = (18 * Math.PI) / 180;
const DEFAULT_WIND_SPEED = 24;
const DEFAULT_AMPLITUDE = 4;
const DEFAULT_PATCH_SIZE = 265;
const DEFAULT_HEIGHT_SCALE = 34;
const DEFAULT_CHOPPY_SCALE = 14;
const DEFAULT_BAND: readonly [number, number] = [0, Number.POSITIVE_INFINITY];
/** What the shader gets for a band that has no upper edge. */
const BAND_INFINITY = 1e30;

const N = FFT_OCEAN_RESOLUTION;
/** One complex number per cell: vec2f. */
const COMPLEX_BYTES = N * N * 2 * 4;
/** One vec4f per cell. */
const VEC4_BYTES = N * N * 4 * 4;
/** Workgroups of 8 x 8 cover the 256 x 256 cells of the spectrum passes. */
const SPECTRUM_GROUPS = N / 8;

type Destroyable = { destroy?: () => void };

/** What `fftOceanSlopeVariance` reads of an ocean made by `createFftOcean`: its current options and its cache. */
interface VarianceSource {
  options(): {
    windDirection: readonly [number, number];
    windSpeed: number;
    amplitude: number;
    patchSize: number;
    band: readonly [number, number];
    smallWaveCutoff: number | undefined;
  };
  /** The variance for `height = 1`; `undefined` until computed, and again after `set` changes the spectrum. */
  cached: number | undefined;
}
const varianceSources = new WeakMap<object, VarianceSource>();

function checkedDepth(depth = Infinity): number {
  if (depth === Infinity) return depth;
  if (typeof depth !== 'number' || !(Math.fround(depth) > 0) || !Number.isFinite(Math.fround(depth))) {
    throw new RangeError('fft-ocean: depth must be positive in f32 metres or Infinity.');
  }
  return depth;
}

/**
 * Called by `set()` when a parameter really changed, so a reader can drop its copies of the old
 * field. Not part of the `FftOcean` interface; a reader of an object that did not come from
 * `createFftOcean` still notices a new `patchSize` by comparing it.
 */
const changeListeners = new WeakMap<object, Set<() => void>>();

/**
 * Creates the field and compiles its compute pipelines. Resolves once they are compiled, so
 * the first `encode` can dispatch them inside a frame.
 */
export async function createFftOcean(
  gpu: Gpu,
  options: FftOceanOptions & {
    /**
     * Borrowed same-device 256² vec4f buffer; populate before encode to bypass Phillips.
     * Store xy = h0(k) in metres × 256² and zw = conjugate of the opposite cell’s xy.
     * A 1 m cosine uses 32768 in one x and the mirror z. Zero row and column 0 (Nyquist).
     * Only size is validated here; device mismatches surface at binding, imaginary output is discarded.
     */
    initialSpectrum?: StorageBuffer;
  } = {},
): Promise<FftOcean> {
  const external = options.initialSpectrum;
  if (external !== undefined && external?.size !== VEC4_BYTES) {
    throw new RangeError(`fft-ocean: initialSpectrum must hold exactly ${VEC4_BYTES} bytes.`);
  }
  let depth = checkedDepth(options.depth);
  let windDirection = normalizeDirection(options.windDirection ?? [Math.cos(DEFAULT_WIND_ANGLE), Math.sin(DEFAULT_WIND_ANGLE)]);
  let windSpeed = options.windSpeed ?? DEFAULT_WIND_SPEED;
  let amplitude = options.amplitude ?? DEFAULT_AMPLITUDE;
  let patchSize = options.patchSize ?? DEFAULT_PATCH_SIZE;
  let band = options.band === undefined ? DEFAULT_BAND : checkBand(options.band);
  /** `undefined` until the caller gives one: the shader then uses `patchSize / 2000` itself. */
  let smallWaveCutoff = options.smallWaveCutoff;
  let seed = options.seed ?? 0;
  assertPositive('windSpeed', windSpeed);
  assertNonNegative('amplitude', amplitude);
  assertPositive('patchSize', patchSize);
  if (smallWaveCutoff !== undefined) assertCutoff(smallWaveCutoff);
  assertSeed(seed);

  const buffers: StorageBuffer[] = [];
  const kernels: Compute[] = [];
  const effects: Effect[] = [];
  const targets: Target[] = [];
  const own = <T>(list: T[], item: T): T => {
    list.push(item);
    return item;
  };
  const buffer = (bytes: number) => own(buffers, storage(gpu, bytes, 'read-write'));
  const releaseAll = () => release({ buffers, kernels, effects, targets });

  // The sampler is cached by the gpu and shared; vgpu has no release call for it.
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });

  let update: Compute;
  let init: Compute | undefined;
  let rows: Compute;
  let columns: Compute;
  let bake: Effect;
  let field: Target;
  try {
    const h0 = external ?? buffer(VEC4_BYTES);
    const specX = buffer(COMPLEX_BYTES);
    const specY = buffer(COMPLEX_BYTES);
    const specZ = buffer(COMPLEX_BYTES);
    const tmpX = buffer(COMPLEX_BYTES);
    const tmpY = buffer(COMPLEX_BYTES);
    const tmpZ = buffer(COMPLEX_BYTES);
    const displacement = buffer(VEC4_BYTES);

    if (!external) {
      init = own(kernels, compute(gpu, spectrumInitShader, { label: 'fft-ocean-init', set: { h0, sim: simUniform(0) } }));
    }
    update = own(
      kernels,
      compute(gpu, spectrumUpdateShader, { label: 'fft-ocean-update', set: { h0, specX, specY, specZ, sim: simUniform(0) } }),
    );
    rows = own(
      kernels,
      compute(gpu, fftRowShader, {
        label: 'fft-ocean-rows',
        set: { inX: specX, inY: specY, inZ: specZ, outX: tmpX, outY: tmpY, outZ: tmpZ },
      }),
    );
    columns = own(
      kernels,
      compute(gpu, fftColShader, {
        label: 'fft-ocean-columns',
        set: { inX: tmpX, inY: tmpY, inZ: tmpZ, disp: displacement },
      }),
    );
    field = own(targets, target(gpu, { size: [N, N], format: 'rgba16float', label: 'fft-ocean-field' }));
    bake = own(effects, effect(gpu, bakeShader, { label: 'fft-ocean-bake', set: { disp: displacement } }));

    await Promise.all(kernels.map((kernel) => kernel.compile()));
  } catch (error) {
    try {
      releaseAll();
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }

  /** True until the initial spectrum has been encoded for the current parameters. */
  let spectrumStale = true;
  let disposed = false;

  function simUniform(time: number) {
    return {
      // The spectrum's waves travel against the vector it is given; negate it so that
      // `windDirection` is where the waves go.
      windDir: [0 - windDirection[0], 0 - windDirection[1]],
      windSpeed,
      amplitude,
      patchSize,
      time,
      depth: depth === Infinity ? 0 : depth,
      // The shader has no infinity to compare with: a very large number does the same.
      band: [band[0], Number.isFinite(band[1]) ? band[1] : BAND_INFINITY],
      // -1 tells the shader to compute `patchSize / 2000` itself.
      smallWaveCutoff: smallWaveCutoff ?? -1,
      seed,
    };
  }

  function live(where: string): void {
    if (disposed) throw new Error(`fft-ocean: ${where} called after dispose().`);
  }

  /** The options the slope variance depends on, as text (Infinity has no JSON form, so it is spelt out). */
  function varianceKey(): string {
    return JSON.stringify([windDirection, windSpeed, amplitude, patchSize, String(band[0]), String(band[1]), String(smallWaveCutoff)]);
  }
  const variance: VarianceSource = {
    options: () => {
      if (external) throw new Error('fft-ocean: slope variance unavailable with initialSpectrum.');
      return { windDirection, windSpeed, amplitude, patchSize, band, smallWaveCutoff };
    },
    cached: undefined,
  };

  const instance: FftOcean = {
    encode(frame, time) {
      live('encode');
      if (!Number.isFinite(time)) throw new Error(`fft-ocean: time must be a finite number of seconds, got ${time}.`);
      const rebuild = spectrumStale ? init : undefined;
      if (rebuild) rebuild.set({ sim: simUniform(0) });
      update.set({ sim: simUniform(time) });
      frame.computePass({ label: 'fft-ocean' }, (pass) => {
        if (rebuild) pass.dispatch(rebuild, SPECTRUM_GROUPS, SPECTRUM_GROUPS);
        pass.dispatch(update, SPECTRUM_GROUPS, SPECTRUM_GROUPS);
        pass.dispatch(rows, N, 1);
        pass.dispatch(columns, N, 1);
      });
      frame.pass(field, bake);
      spectrumStale = false;
    },
    set(values) {
      live('set');
      // Validate everything before applying anything, so a bad value changes nothing.
      const nextDirection = values.windDirection === undefined ? undefined : normalizeDirection(values.windDirection);
      if (values.windSpeed !== undefined) assertPositive('windSpeed', values.windSpeed);
      if (values.amplitude !== undefined) assertNonNegative('amplitude', values.amplitude);
      if (values.patchSize !== undefined) assertPositive('patchSize', values.patchSize);
      const nextBand = values.band === undefined ? undefined : checkBand(values.band);
      if (values.smallWaveCutoff !== undefined) assertCutoff(values.smallWaveCutoff);
      if (values.seed !== undefined) assertSeed(values.seed);
      const nextDepth = values.depth === undefined ? depth : checkedDepth(values.depth);
      const keyBefore = varianceKey();
      let changed = nextDepth !== depth;
      depth = nextDepth;
      if (nextDirection && (nextDirection[0] !== windDirection[0] || nextDirection[1] !== windDirection[1])) {
        windDirection = nextDirection;
        spectrumStale = true;
        changed = true;
      }
      if (values.windSpeed !== undefined && values.windSpeed !== windSpeed) {
        windSpeed = values.windSpeed;
        spectrumStale = true;
        changed = true;
      }
      if (values.amplitude !== undefined && values.amplitude !== amplitude) {
        amplitude = values.amplitude;
        spectrumStale = true;
        changed = true;
      }
      if (values.patchSize !== undefined && values.patchSize !== patchSize) {
        patchSize = values.patchSize;
        spectrumStale = true;
        changed = true;
      }
      if (nextBand && (nextBand[0] !== band[0] || nextBand[1] !== band[1])) {
        band = nextBand;
        spectrumStale = true;
        changed = true;
      }
      if (values.smallWaveCutoff !== undefined && values.smallWaveCutoff !== smallWaveCutoff) {
        smallWaveCutoff = values.smallWaveCutoff;
        spectrumStale = true;
        changed = true;
      }
      if (values.seed !== undefined && values.seed !== seed) {
        seed = values.seed;
        spectrumStale = true;
        changed = true;
      }
      // Everything but the seed changes the variance; the seed only picks the random numbers.
      if (varianceKey() !== keyBefore) variance.cached = undefined;
      if (changed) for (const listener of changeListeners.get(instance) ?? []) listener();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
    },
    get texture() {
      live('texture');
      return field;
    },
    sampler: samp,
    get patchSize() {
      return patchSize;
    },
    resolution: N,
  };
  changeListeners.set(instance, new Set());
  varianceSources.set(instance, variance);
  return instance;
}

/**
 * The value `set()` accepts for a uniform of type `FftOceanSurface`: the ocean's patch size and the
 * scales applied to the unscaled field. Defaults: height 34, choppy 14.
 */
export function fftOceanSurfaceUniform(
  ocean: FftOcean,
  scale: { height?: number; choppy?: number } = {},
): FftOceanSurfaceValue {
  return {
    patchSize: ocean.patchSize,
    heightScale: scale.height ?? DEFAULT_HEIGHT_SCALE,
    choppyScale: scale.choppy ?? DEFAULT_CHOPPY_SCALE,
    _pad: 0,
  };
}

// ---------------------------------------------------------------------------------------------
// Cascades: three fields of different patch size, each carrying one band of wave numbers.
//
// Design of this item, not Tessendorf's (section 4.3 gives one field; the splitting of the spectrum
// into bands and the `1 / patchSize^2` factor below are ours): the energy of a wave is P(k) times the
// area of a cell of wave numbers, (2 pi / patchSize)^2, and `spectrum-init.wgsl` has no such factor,
// so `amplitude_i = amplitude * (265 / patchSizes[i])^2` puts it there (265 m is the default patch,
// so `amplitude` means "as a 265 m field"). Patch i starts at waves 6.5 cells of its own long
// (`b_i = 13 pi / patchSizes[i]`, no cell on the edge) and the bands do not overlap. Seed i makes
// the three fields independent.
// ---------------------------------------------------------------------------------------------

const DEFAULT_PATCH_SIZES: readonly [number, number, number] = [265, 43, 7];
/** `amplitude` means the sea of a field this wide. */
const REFERENCE_PATCH_SIZE = DEFAULT_PATCH_SIZE;
const DEFAULT_CASCADE_WEIGHTS: readonly [number, number, number] = [1, 1, 0];

export interface FftOceanCascadesOptions {
  /**
   * Metres, largest first, exactly three. Default [265, 43, 7]. Each ratio between neighbours is
   * from 2 to 9. After `set({ patchSizes })`, set your `FftOceanCascades` uniform again.
   */
  patchSizes?: readonly [number, number, number];
  /** As `createFftOcean`. */
  windDirection?: readonly [number, number];
  /** As `createFftOcean`. */
  windSpeed?: number;
  /** As `createFftOcean`, for a 265 m field: the same value gives the same waves for any `patchSizes`. */
  amplitude?: number;
  /**
   * Metres, one value for the three fields. Default `patchSizes[2] / 400`, which follows
   * `set({ patchSizes })` until a value has been given.
   */
  smallWaveCutoff?: number;
}

export interface FftOceanCascades {
  /**
   * Encodes the three fields, 3 compute passes and 3 bake passes, into `frame`. Once per frame,
   * before the pass that reads the textures. Throws for a `time` that is not finite, before
   * encoding anything. Time is a 32-bit float in the shader: the fastest wave of a 7 m field turns
   * at 39.9 rad/s, so keep it under about ten minutes.
   */
  encode(frame: Frame, time: number): void;
  /** Takes effect at the next `encode`. Changes nothing when it throws. */
  set(values: FftOceanCascadesOptions): void;
  /**
   * Releases the three fields. Calling it again does nothing. Call it only after the frame that
   * encoded this instance has been submitted, and after whatever holds `cascades[i]` (a reader, a
   * foam) has been disposed.
   */
  dispose(): void;
  /**
   * The three fields, largest patch first. Read `texture` and `patchSize` only: calling `set`,
   * `encode` or `dispose` on one of them is not supported and is not detected.
   */
  readonly cascades: readonly [FftOcean, FftOcean, FftOcean];
  /** Linear filtering, repeat in both directions. */
  readonly sampler: GPUSampler;
  readonly patchSizes: readonly [number, number, number];
}

/** The value for a uniform of type `FftOceanCascades` (see `fft-ocean.wgsl`). */
export interface FftOceanCascadesValue {
  patchSizes: [number, number, number];
  heightScale: number;
  weights: [number, number, number];
  choppyScale: number;
}

/** What each of the three fields is created with, and given again by `set`. */
function cascadeOptions(
  patchSizes: readonly [number, number, number],
  amplitude: number,
  cutoff: number,
): { patchSize: number; amplitude: number; band: [number, number]; smallWaveCutoff: number }[] {
  const edges = [0, 13 * Math.PI / patchSizes[1], 13 * Math.PI / patchSizes[2], Number.POSITIVE_INFINITY];
  return patchSizes.map((patchSize, index) => ({
    patchSize,
    amplitude: amplitude * (REFERENCE_PATCH_SIZE / patchSize) ** 2,
    band: [edges[index]!, edges[index + 1]!] as [number, number],
    smallWaveCutoff: cutoff,
  }));
}

/**
 * Creates three fields of different patch size, each with its own band of waves, and adds them in the
 * shader (`fftOceanCascadesDisplacement`, `fftOceanCascadesSample`). Resolves once the compute
 * pipelines are compiled (12 kernels, but the gpu shares one pipeline per shader, so 4 are created); if one field fails, the others are disposed and it rejects with the first error.
 */
export async function createFftOceanCascades(gpu: Gpu, options: FftOceanCascadesOptions = {}): Promise<FftOceanCascades> {
  let patchSizes = checkPatchSizes(options.patchSizes ?? DEFAULT_PATCH_SIZES);
  const windSpeed = options.windSpeed ?? DEFAULT_WIND_SPEED;
  const amplitude = options.amplitude ?? DEFAULT_AMPLITUDE;
  let currentAmplitude = amplitude;
  assertPositive('windSpeed', windSpeed);
  assertNonNegative('amplitude', amplitude);
  if (options.windDirection !== undefined) normalizeDirection(options.windDirection);
  /** `undefined` until the caller gives one: the default follows the smallest patch. */
  let givenCutoff = options.smallWaveCutoff;
  if (givenCutoff !== undefined) assertCutoff(givenCutoff);
  const cutoff = givenCutoff ?? patchSizes[2] / 400;
  const plan = cascadeOptions(patchSizes, amplitude, cutoff);
  assertFiniteAmplitudes(plan);

  const settled = await Promise.allSettled(
    plan.map((cascade, index) =>
      createFftOcean(gpu, {
        ...cascade,
        windSpeed,
        seed: index,
        ...(options.windDirection === undefined ? {} : { windDirection: options.windDirection }),
      }),
    ),
  );
  const created = settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
  const failed = settled.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failed) {
    for (const field of created) {
      try {
        field.dispose();
      } catch {
        // Cleanup must not replace the construction error.
      }
    }
    throw failed.reason;
  }
  const cascades = created as unknown as readonly [FftOcean, FftOcean, FftOcean];

  let disposed = false;
  function live(where: string): void {
    if (disposed) throw new Error(`fft-ocean: ${where} called after dispose().`);
  }

  return {
    encode(frame, time) {
      live('encode');
      if (!Number.isFinite(time)) throw new Error(`fft-ocean: time must be a finite number of seconds, got ${time}.`);
      for (const field of cascades) field.encode(frame, time);
    },
    set(values) {
      live('set');
      // Validate everything before applying anything, so a bad value changes nothing.
      const nextPatchSizes = values.patchSizes === undefined ? undefined : checkPatchSizes(values.patchSizes);
      if (values.windDirection !== undefined) normalizeDirection(values.windDirection);
      if (values.windSpeed !== undefined) assertPositive('windSpeed', values.windSpeed);
      if (values.amplitude !== undefined) assertNonNegative('amplitude', values.amplitude);
      if (values.smallWaveCutoff !== undefined) assertCutoff(values.smallWaveCutoff);
      const sizes = nextPatchSizes ?? patchSizes;
      const nextAmplitude = values.amplitude ?? currentAmplitude;
      const nextGiven = values.smallWaveCutoff ?? givenCutoff;
      const next = cascadeOptions(sizes, nextAmplitude, nextGiven ?? sizes[2] / 400);
      assertFiniteAmplitudes(next);

      // Hand each field only what the caller changed and what depends on it: a field's own `set`
      // ignores equal values, but a direction normalized twice may differ in the last bit.
      const sizesChanged = nextPatchSizes !== undefined;
      cascades.forEach((field, index) => {
        const change: FftOceanOptions = {};
        if (values.windDirection !== undefined) change.windDirection = values.windDirection;
        if (values.windSpeed !== undefined) change.windSpeed = values.windSpeed;
        if (values.amplitude !== undefined || sizesChanged) change.amplitude = next[index]!.amplitude;
        if (sizesChanged) {
          change.patchSize = next[index]!.patchSize;
          change.band = next[index]!.band;
        }
        if (values.smallWaveCutoff !== undefined || (sizesChanged && givenCutoff === undefined)) {
          change.smallWaveCutoff = next[index]!.smallWaveCutoff;
        }
        field.set(change);
      });
      patchSizes = sizes;
      currentAmplitude = nextAmplitude;
      givenCutoff = nextGiven;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const field of cascades) field.dispose();
    },
    cascades,
    sampler: cascades[0].sampler,
    get patchSizes() {
      return patchSizes;
    },
  };
}

/**
 * The value `set()` accepts for a uniform of type `FftOceanCascades`: the three patch sizes, the
 * scales applied to the unscaled fields, and how much each field counts (1 fully, 0 not at all,
 * above 1 exaggerates it). Defaults: height 34, choppy 14, weights [1, 1, 0]: the smallest field is
 * too fine for a mesh, so the vertex shader leaves it out and the fragment shader adds it.
 */
export function fftOceanCascadesUniform(
  sea: FftOceanCascades,
  scale: { height?: number; choppy?: number; weights?: readonly [number, number, number] } = {},
): FftOceanCascadesValue {
  const weights = scale.weights ?? DEFAULT_CASCADE_WEIGHTS;
  if (!Array.isArray(weights) || weights.length !== 3 || weights.some((weight) => typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0)) {
    throw new RangeError(`fft-ocean: weights must be three finite numbers of at least 0, got ${JSON.stringify(weights)}.`);
  }
  return {
    patchSizes: [...sea.patchSizes],
    heightScale: scale.height ?? DEFAULT_HEIGHT_SCALE,
    weights: [weights[0]!, weights[1]!, weights[2]!],
    choppyScale: scale.choppy ?? DEFAULT_CHOPPY_SCALE,
  };
}

// ---------------------------------------------------------------------------------------------
// Slope variance of a field, from its spectrum (for the roughness a shader no longer draws).
//
// Written from `meta.ts` `derivation.equations`: for the 65,536 cells k = 2 pi (x - 128, z - 128) / patchSize,
// E|h(k, t)|^2 = P(k) + P(-k) (h0 = sqrt(P / 2) * g, g two independent N(0, 1) numbers), a slope along an axis
// is i k_axis h, and the inverse transform with 1 / N^2 gives mean(Y^2) = 1 / N^4 * sum |h|^2 (Parseval), so
// the mean of the two axes' slope variances is height^2 / N^4 * sum 0.5 |k|^2 (P(k) + P(-k)).
// ---------------------------------------------------------------------------------------------

const GRAVITY = 9.81;

/** `P(kx, kz)` of `meta.ts` with the band; `wind` is the unit vector the spectrum is given (the negated direction). */
function phillips(
  kx: number,
  kz: number,
  wind: readonly [number, number],
  windSpeed: number,
  amplitude: number,
  band: readonly [number, number],
  cutoff: number,
): number {
  const k2 = kx * kx + kz * kz;
  const k = Math.sqrt(k2);
  if (k < 1e-4 || !(k >= band[0] && k < band[1])) return 0;
  const along = (kx / k) * wind[0] + (kz / k) * wind[1];
  const L = (windSpeed * windSpeed) / GRAVITY;
  const value = ((amplitude * Math.exp(-1 / (k2 * L * L))) / (k2 * k2)) * along * along * Math.exp(-k2 * cutoff * cutoff);
  return along < 0 ? value * 0.07 : value;
}

/** The variance of the field for `height = 1`, summed over the cells. */
function unitSlopeVariance(source: VarianceSource): number {
  if (source.cached !== undefined) return source.cached;
  const { windDirection, windSpeed, amplitude, patchSize, band, smallWaveCutoff } = source.options();
  const wind: [number, number] = [0 - windDirection[0], 0 - windDirection[1]];
  const cutoff = smallWaveCutoff ?? patchSize / 2000;
  let sum = 0;
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const kx = (2 * Math.PI * (x - N / 2)) / patchSize;
      const kz = (2 * Math.PI * (z - N / 2)) / patchSize;
      // -k is evaluated for real, also for the cells of the first row and column, whose mirror is off the grid.
      const both = phillips(kx, kz, wind, windSpeed, amplitude, band, cutoff) + phillips(-kx, -kz, wind, windSpeed, amplitude, band, cutoff);
      sum += 0.5 * (kx * kx + kz * kz) * both;
    }
  }
  source.cached = sum / N ** 4;
  return source.cached;
}

function heightOf(scale: { height?: number }): number {
  const height = scale.height ?? DEFAULT_HEIGHT_SCALE;
  if (typeof height !== 'number' || !Number.isFinite(height)) {
    throw new RangeError(`fft-ocean: height must be a finite number, got ${String(height)}.`);
  }
  return height;
}

function varianceSourceOf(ocean: object): VarianceSource {
  const source = typeof ocean === 'object' && ocean !== null ? varianceSources.get(ocean) : undefined;
  if (!source) throw new TypeError('fft-ocean: fftOceanSlopeVariance needs an object made by createFftOcean.');
  return source;
}

/**
 * Mean per-axis slope variance (half the total, `(E[(dY/dx)^2] + E[(dY/dz)^2]) / 2`) of the scaled height
 * `Y * height` of one field, dimensionless: what the field's waves add to the roughness of a shader that
 * does not draw them. An expectation over the random numbers, computed on the CPU from the spectrum of the
 * options last given to `set` (the textures show them after the next `encode`), not read back from the
 * GPU; it is the same for any `seed` and does not depend on time. It costs one pass over 65,536 cells when
 * called after an option other than `seed` changed, and nothing otherwise. It works after `dispose`. Pass
 * the same `height` as the surface uniform (default 34). Throws `TypeError` for an object that
 * `createFftOcean` did not make and `RangeError` for a `height` that is not finite.
 */
export function fftOceanSlopeVariance(ocean: FftOcean, scale: { height?: number } = {}): number {
  const source = varianceSourceOf(ocean);
  const height = heightOf(scale);
  return height * height * unitSlopeVariance(source);
}

/**
 * `fftOceanSlopeVariance` of each of the three fields, largest first: write them into a `vec3f` uniform
 * of your own, and again after every `sea.set(...)`; nothing detects a stale value.
 */
export function fftOceanCascadesSlopeVariance(
  sea: FftOceanCascades,
  scale: { height?: number } = {},
): [number, number, number] {
  const fields = typeof sea === 'object' && sea !== null ? sea.cascades : undefined;
  if (!Array.isArray(fields) || fields.length !== 3) {
    throw new TypeError('fft-ocean: fftOceanSlopeVariance needs an object made by createFftOcean.');
  }
  const height = heightOf(scale);
  return [
    fftOceanSlopeVariance(fields[0]!, { height }),
    fftOceanSlopeVariance(fields[1]!, { height }),
    fftOceanSlopeVariance(fields[2]!, { height }),
  ];
}

/**
 * The CPU twin of `fftOceanCascadesLostVariance` in `fft-ocean.wgsl`: the mean per-axis slope variance the
 * shader no longer draws, `sum variance[i] * (1 - clamp(weights[i], 0, 1)^2)`. `weights[i]` is the fraction
 * of its full strength cascade `i` is drawn at (the fade, 0..1), not the drawn weight; a weight outside 0..1
 * is clamped. Never negative for `variance >= 0`.
 */
export function fftOceanCascadesLostVarianceCpu(
  variance: readonly [number, number, number],
  weights: readonly [number, number, number],
): number {
  let lost = 0;
  for (let i = 0; i < 3; i++) {
    const weight = Math.min(Math.max(weights[i]!, 0), 1);
    lost += variance[i]! * (1 - weight * weight);
  }
  return lost;
}

/** A copy of `sizes`, or a `RangeError` unless they are three decreasing sizes with neighbouring ratios from 2 to 9. */
function checkPatchSizes(sizes: readonly number[]): [number, number, number] {
  const fail = (why: string): never => {
    throw new RangeError(`fft-ocean: patchSizes ${why}, got ${JSON.stringify(sizes)}.`);
  };
  if (!Array.isArray(sizes) || sizes.length !== 3) return fail('must be exactly three numbers');
  if (sizes.some((size) => typeof size !== 'number' || !Number.isFinite(size) || size <= 0)) return fail('must be finite numbers above 0');
  for (const index of [0, 1]) {
    const ratio = sizes[index]! / sizes[index + 1]!;
    if (!(ratio > 1)) return fail('must be strictly decreasing, largest first');
    if (ratio < 2 || ratio > 9) return fail('must have a ratio from 2 to 9 between neighbours');
  }
  return [sizes[0]!, sizes[1]!, sizes[2]!];
}

function assertFiniteAmplitudes(plan: readonly { amplitude: number }[]): void {
  if (plan.some((cascade) => !Number.isFinite(cascade.amplitude))) {
    throw new RangeError('fft-ocean: amplitude is too large for the smallest patch size: a field\'s amplitude is not finite.');
  }
}

export interface FftOceanReaderOptions {
  /** Reads of the field per second of the `time` given to `capture`. Default 10. */
  rate?: number;
  /** Same scale as the surface uniform's height. Default 34. */
  height?: number;
  /** Same scale as the surface uniform's choppy. Default 14. */
  choppy?: number;
}

export interface FftOceanReader {
  /**
   * Call it right after every `ocean.encode(frame, time)`, with the same `frame` and `time`. Starts a
   * read of `ocean.texture` when one is due (the first call, then once every `1 / rate` seconds of
   * `time`) and none is running. The read starts after the frame has been submitted and finished
   * (`frame.done`); `capture` never opens a frame and never dispatches or draws.
   *
   * Every call notes its `time`, also when no read starts, and a copy is stamped with the latest time
   * noted when its read starts: if a later frame was submitted before then, the copy holds that
   * frame's field and gets that frame's time. If you cancel the frame, the copy holds the field of
   * an earlier `encode` under the later time. A read that failed (or came back with an unexpected
   * layout) is thrown from the next `capture` call, once.
   */
  capture(frame: Frame, time: number): void;
  /**
   * Water height in metres at a world point, `time` seconds into the sea. 0 until `ready`. It
   * comes from the two newest copies, blended in time; a copy is at most one read interval plus
   * the read latency old, so the answer can be that stale.
   */
  heightAt(x: number, z: number, time: number): number;
  /** Unit surface normal at a world point, from the same copies. (0, 1, 0) until `ready`. */
  normalAt(x: number, z: number, time: number): [number, number, number];
  /** True once a first copy of the field has arrived (and after a parameter change, once a new one has). */
  readonly ready: boolean;
  /** Stops reading and forgets the copies. A read that is still running is ignored when it arrives. */
  dispose(): void;
}

const DEFAULT_READ_RATE = 10;
/** Iterations of the rest-position solve in `heightAt`; as many as `gerstnerHeightAt` uses. */
const REST_ITERATIONS = 8;
/** Slack for a due time that is one rounding error short, e.g. 0.30000000000000004 - 0.2. */
const DUE_EPSILON = 1e-9;

interface FieldCopy {
  /** The `time` the field was encoded for. */
  time: number;
  /** `ocean.patchSize` when the copy was started. */
  patchSize: number;
  /** N * N texels of 4 half floats (X, Y, Z, W) as raw 16-bit values, unscaled, row z, column x. */
  data: Uint16Array;
}

/** Bytes of the field as `texture.color.read` returns it: N * N texels of 4 half floats, rows not padded. */
const FIELD_BYTES = N * N * 4 * 2;

/** Every 16-bit pattern as the float it stands for; built on first use. */
let halfTable: Float32Array | undefined;

/**
 * IEEE-754 binary16 to float, with a lookup table of all 65,536 patterns built once. Exact for every
 * pattern, including subnormals, signed zeros, infinities and NaN. Exported so the tests can compare
 * it with the library's own decode; the reader is its only user.
 */
export function halfToFloat(bits: number): number {
  halfTable ??= buildHalfTable();
  return halfTable[bits & 0xffff]!;
}

function buildHalfTable(): Float32Array {
  const table = new Float32Array(65536);
  for (let bits = 0; bits < 65536; bits++) {
    const sign = bits & 0x8000 ? -1 : 1;
    const exponent = (bits >> 10) & 0x1f;
    const mantissa = bits & 0x3ff;
    if (exponent === 0) table[bits] = sign * mantissa * 2 ** -24;
    else if (exponent === 0x1f) table[bits] = mantissa === 0 ? sign * Number.POSITIVE_INFINITY : Number.NaN;
    else table[bits] = sign * (mantissa + 1024) * 2 ** (exponent - 25);
  }
  return table;
}

const HOST_IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/**
 * The 16-bit texels of the bytes `read` returned. Throws when the layout is not the expected one.
 *
 * It keeps a view of `bytes` and does not copy them: `Texture.read` returns the array that
 * `Readback.readTexture` built for that call (`new Uint8Array(...)` at packages/core/src/readback.ts line 58,
 * and line 174 on the mock adapter), so nothing else writes to it and it starts at byte 0 of its own
 * buffer. A byte offset that is not even, or a big-endian host, falls back to reading 16-bit values one by one.
 */
function texelsOf(bytes: Uint8Array): Uint16Array {
  if (bytes.byteLength !== FIELD_BYTES) {
    throw new Error(
      `fft-ocean: reading the field gave ${bytes.byteLength} bytes, expected ${FIELD_BYTES} (${N} x ${N} rgba16float, rows not padded).`,
    );
  }
  if (HOST_IS_LITTLE_ENDIAN && bytes.byteOffset % 2 === 0) return new Uint16Array(bytes.buffer, bytes.byteOffset, N * N * 4);
  const texels = new Uint16Array(N * N * 4);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < texels.length; index++) texels[index] = view.getUint16(index * 2, true);
  return texels;
}

/**
 * Reads the sea from the CPU at a low rate, so a boat can float on it. See `FftOceanReader`.
 *
 * It keeps the two newest copies of the field with the time each was encoded for. A query blends
 * them linearly in time, continuing the same line past the newest for at most one read interval and
 * holding after that. In a copy, the displacement of a rest position is a bilinear sample that wraps
 * every `patchSize`, scaled as in `fft-ocean.wgsl`: (-X * choppy, Y * height, -Z * choppy). The height
 * at a world point solves for the rest position that lands on it, as `gerstnerHeightAt` does.
 *
 * A parameter change (`set` with a new wind or patch size) and `dispose` drop the copies, and the
 * result of a read that was running at the time is ignored.
 */
export function createFftOceanReader(ocean: FftOcean, options: FftOceanReaderOptions = {}): FftOceanReader {
  const rate = options.rate ?? DEFAULT_READ_RATE;
  const heightScale = options.height ?? DEFAULT_HEIGHT_SCALE;
  const choppyScale = options.choppy ?? DEFAULT_CHOPPY_SCALE;
  assertPositive('reader rate', rate);
  assertFinite('reader height', heightScale);
  assertFinite('reader choppy', choppyScale);
  const interval = 1 / rate;

  let older: FieldCopy | undefined;
  let newer: FieldCopy | undefined;
  let reading = false;
  let lastStart: number | undefined;
  /** The `time` of the latest `capture` call. */
  let latestTime = 0;
  /** A read that failed, thrown by the next `capture`. */
  let failure: { error: unknown } | undefined;
  let disposed = false;
  /** Bumped by every change that makes a read in flight obsolete. */
  let generation = 0;

  const forget = () => {
    generation++;
    older = undefined;
    newer = undefined;
    // The next capture, once the read that is running has ended, starts a read of the new field.
    lastStart = undefined;
  };
  const listeners = changeListeners.get(ocean);
  listeners?.add(forget);

  const oceanAlive = (): boolean => {
    try {
      void ocean.texture;
      return true;
    } catch {
      return false;
    }
  };
  const obsolete = (token: number, patchSize: number) =>
    disposed || token !== generation || patchSize !== ocean.patchSize || !oceanAlive();

  function accept(copy: FieldCopy): void {
    if (newer && copy.time === newer.time) {
      newer = copy;
    } else if (newer && copy.time < newer.time) {
      // The caller moved time backwards: the older copies belong to another stretch of time.
      older = undefined;
      newer = copy;
    } else {
      older = newer;
      newer = copy;
    }
  }

  async function read(done: Promise<void>, token: number, patchSize: number): Promise<void> {
    try {
      await done;
      if (obsolete(token, patchSize)) return;
      // The pixels are taken when `read` runs, so the stamp is the latest time noted right before it.
      const time = latestTime;
      const bytes = await ocean.texture.color.read({ mipLevel: 0, region: 'all' });
      if (obsolete(token, patchSize)) return;
      accept({ time, patchSize, data: texelsOf(bytes) });
    } catch (error) {
      // A read that fails because the field it asked for is gone is not an error; any other failure is
      // kept for the next `capture`.
      if (!obsolete(token, patchSize)) failure = { error };
    } finally {
      reading = false;
    }
  }

  // Scratch for one query: the blend of the copies and the scaled displacement at a rest position.
  const displaced = [0, 0, 0];
  let from: FieldCopy | undefined;
  let to: FieldCopy | undefined;
  let along = 0;

  /** Picks the copies and the weight of `to` for a query at `time`. */
  function prepare(time: number): boolean {
    if (!newer) return false;
    if (!older) {
      from = newer;
      to = newer;
      along = 0;
      return true;
    }
    const span = newer.time - older.time;
    const last = Math.min(time, newer.time + interval);
    from = older;
    to = newer;
    along = Math.max(0, (last - older.time) / span);
    return true;
  }

  /** Scaled displacement of the rest position (x, z), blended in time, into `displaced`. */
  function displacementAt(x: number, z: number): void {
    const a = from!;
    const b = to!;
    sample(a, x, z, displaced);
    if (along !== 0) {
      const ax = displaced[0]!;
      const ay = displaced[1]!;
      const az = displaced[2]!;
      sample(b, x, z, displaced);
      displaced[0] = ax + along * (displaced[0]! - ax);
      displaced[1] = ay + along * (displaced[1]! - ay);
      displaced[2] = az + along * (displaced[2]! - az);
    }
    displaced[0] = -displaced[0]! * choppyScale;
    displaced[1] = displaced[1]! * heightScale;
    displaced[2] = -displaced[2]! * choppyScale;
  }

  /** Rest position of the latest `solveRest`. */
  let restX = 0;
  let restZ = 0;

  /** Finds the rest position that the displacement carries onto the world point (x, z), into `restX`, `restZ`. */
  function solveRest(x: number, z: number): void {
    restX = x;
    restZ = z;
    if (choppyScale === 0) return;
    for (let i = 0; i < REST_ITERATIONS; i++) {
      displacementAt(restX, restZ);
      restX = x - displaced[0]!;
      restZ = z - displaced[2]!;
    }
  }

  return {
    capture(frame, time) {
      if (!Number.isFinite(time)) throw new Error(`fft-ocean: reader time must be a finite number of seconds, got ${time}.`);
      // Noted on every call, also when no read starts: the stamp of the copy is taken when its read starts.
      latestTime = time;
      if (disposed) return;
      if (failure) {
        const { error } = failure;
        failure = undefined;
        throw error;
      }
      if (reading) return;
      // Due on the first call, and again once `interval` seconds of the given time have passed.
      if (lastStart !== undefined && time >= lastStart && time - lastStart < interval - DUE_EPSILON) return;
      reading = true;
      lastStart = time;
      void read(frame.done, generation, ocean.patchSize);
    },
    heightAt(x, z, time) {
      if (!prepare(time)) return 0;
      solveRest(x, z);
      displacementAt(restX, restZ);
      return displaced[1]!;
    },
    normalAt(x, z, time) {
      if (!prepare(time)) return [0, 1, 0];
      solveRest(x, z);
      const rx = restX;
      const rz = restZ;
      // Tangents of the displaced surface from central differences one texel apart.
      const step = from!.patchSize / N;
      displacementAt(rx + step, rz);
      const [xpx, xpy, xpz] = [displaced[0]!, displaced[1]!, displaced[2]!];
      displacementAt(rx - step, rz);
      const [xmx, xmy, xmz] = [displaced[0]!, displaced[1]!, displaced[2]!];
      displacementAt(rx, rz + step);
      const [zpx, zpy, zpz] = [displaced[0]!, displaced[1]!, displaced[2]!];
      displacementAt(rx, rz - step);
      const [zmx, zmy, zmz] = [displaced[0]!, displaced[1]!, displaced[2]!];
      const scale = 1 / (2 * step);
      // tangentX = (1, 0, 0) + dD/dx, tangentZ = (0, 0, 1) + dD/dz; normal = cross(tangentZ, tangentX).
      const tx = [1 + (xpx - xmx) * scale, (xpy - xmy) * scale, (xpz - xmz) * scale] as const;
      const tz = [(zpx - zmx) * scale, (zpy - zmy) * scale, 1 + (zpz - zmz) * scale] as const;
      let nx = tz[1] * tx[2] - tz[2] * tx[1];
      let ny = tz[2] * tx[0] - tz[0] * tx[2];
      let nz = tz[0] * tx[1] - tz[1] * tx[0];
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const length = Math.hypot(nx, ny, nz);
      return length > 0 ? [nx / length, ny / length, nz / length] : [0, 1, 0];
    },
    get ready() {
      return newer !== undefined;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners?.delete(forget);
      forget();
    },
  };
}

/**
 * Unscaled (X, Y, Z) of `copy` at the rest position (x, z): bilinear between texel centres, wrapping
 * every patch. Decodes the four texels it touches, and nothing else.
 */
function sample(copy: FieldCopy, x: number, z: number, out: number[]): void {
  const fx = (x / copy.patchSize) * N - 0.5;
  const fz = (z / copy.patchSize) * N - 0.5;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);
  const z0 = wrap(iz);
  const z1 = wrap(iz + 1);
  const data = copy.data;
  const table = (halfTable ??= buildHalfTable());
  const a = (z0 * N + x0) * 4;
  const b = (z0 * N + x1) * 4;
  const c = (z1 * N + x0) * 4;
  const d = (z1 * N + x1) * 4;
  for (let channel = 0; channel < 3; channel++) {
    const va = table[data[a + channel]!]!;
    const vc = table[data[c + channel]!]!;
    const top = va + tx * (table[data[b + channel]!]! - va);
    const bottom = vc + tx * (table[data[d + channel]!]! - vc);
    out[channel] = top + tz * (bottom - top);
  }
}

/** A texel index wrapped into 0 .. N - 1. */
function wrap(index: number): number {
  return ((index % N) + N) % N;
}

/** Kernels and effects first (they hold bindings to the buffers and the target), then the resources. */
function release(resources: {
  buffers: StorageBuffer[];
  kernels: Compute[];
  effects: Effect[];
  targets: Target[];
}): void {
  for (const created of resources.kernels) created.dispose();
  for (const created of resources.effects) created.dispose();
  for (const created of resources.buffers) (created as Destroyable).destroy?.();
  for (const created of resources.targets) {
    // The public `Target` type has no destroy; offscreen targets implement it. Fall back to the textures.
    const destroyable = created as Target & Destroyable;
    if (destroyable.destroy) destroyable.destroy();
    else for (const texture of created.colors) texture.destroy();
  }
}

function normalizeDirection(direction: readonly [number, number]): [number, number] {
  const length = Math.hypot(direction[0], direction[1]);
  if (!Number.isFinite(length) || length === 0) {
    throw new Error(`fft-ocean: windDirection must be two finite numbers that are not both 0, got [${direction[0]}, ${direction[1]}].`);
  }
  return [direction[0] / length, direction[1] / length];
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`fft-ocean: ${name} must be a finite number above 0, got ${value}.`);
  }
}

/** A copy of `band`, or a `RangeError` unless `0 <= kMin < kMax` and `kMin` is finite. */
function checkBand(band: readonly [number, number]): readonly [number, number] {
  const [kMin, kMax] = Array.isArray(band) ? band : [Number.NaN, Number.NaN];
  if (typeof kMin !== 'number' || typeof kMax !== 'number' || !Number.isFinite(kMin) || !(kMin >= 0) || !(kMin < kMax)) {
    throw new RangeError(`fft-ocean: band must be [kMin, kMax] with 0 <= kMin < kMax and kMin finite, got [${String(kMin)}, ${String(kMax)}].`);
  }
  return [kMin, kMax];
}

function assertCutoff(value: number): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`fft-ocean: smallWaveCutoff must be a finite number of metres of at least 0, got ${String(value)}.`);
  }
}

function assertSeed(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 4294967295) {
    throw new RangeError(`fft-ocean: seed must be an integer from 0 to 4294967295, got ${String(value)}.`);
  }
}

function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new Error(`fft-ocean: ${name} must be a finite number, got ${value}.`);
}

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`fft-ocean: ${name} must be a finite number of at least 0, got ${value}.`);
  }
}
