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
 */
import { compute, effect, sampler, storage, target } from 'vgpu';
import type { Compute, Effect, Frame, Gpu, StorageBuffer, Target } from 'vgpu';

import bakeShader from './passes/bake.wgsl';
import fftColShader from './passes/fft-col.wgsl';
import fftRowShader from './passes/fft-row.wgsl';
import spectrumInitShader from './passes/spectrum-init.wgsl';
import spectrumUpdateShader from './passes/spectrum-update.wgsl';

export interface FftOceanOptions {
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

const N = FFT_OCEAN_RESOLUTION;
/** One complex number per cell: vec2f. */
const COMPLEX_BYTES = N * N * 2 * 4;
/** One vec4f per cell. */
const VEC4_BYTES = N * N * 4 * 4;
/** Workgroups of 8 x 8 cover the 256 x 256 cells of the spectrum passes. */
const SPECTRUM_GROUPS = N / 8;

type Destroyable = { destroy?: () => void };

/**
 * Creates the field and compiles its four compute pipelines. Resolves once they are compiled, so
 * the first `encode` can dispatch them inside a frame.
 */
export async function createFftOcean(gpu: Gpu, options: FftOceanOptions = {}): Promise<FftOcean> {
  let windDirection = normalizeDirection(options.windDirection ?? [Math.cos(DEFAULT_WIND_ANGLE), Math.sin(DEFAULT_WIND_ANGLE)]);
  let windSpeed = options.windSpeed ?? DEFAULT_WIND_SPEED;
  let amplitude = options.amplitude ?? DEFAULT_AMPLITUDE;
  let patchSize = options.patchSize ?? DEFAULT_PATCH_SIZE;
  assertPositive('windSpeed', windSpeed);
  assertNonNegative('amplitude', amplitude);
  assertPositive('patchSize', patchSize);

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
  let init: Compute;
  let rows: Compute;
  let columns: Compute;
  let bake: Effect;
  let field: Target;
  try {
    const h0 = buffer(VEC4_BYTES);
    const specX = buffer(COMPLEX_BYTES);
    const specY = buffer(COMPLEX_BYTES);
    const specZ = buffer(COMPLEX_BYTES);
    const tmpX = buffer(COMPLEX_BYTES);
    const tmpY = buffer(COMPLEX_BYTES);
    const tmpZ = buffer(COMPLEX_BYTES);
    const displacement = buffer(VEC4_BYTES);

    init = own(kernels, compute(gpu, spectrumInitShader, { label: 'fft-ocean-init', set: { h0, sim: simUniform(0) } }));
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
      _pad: [0, 0],
    };
  }

  function live(where: string): void {
    if (disposed) throw new Error(`fft-ocean: ${where} called after dispose().`);
  }

  return {
    encode(frame, time) {
      live('encode');
      if (!Number.isFinite(time)) throw new Error(`fft-ocean: time must be a finite number of seconds, got ${time}.`);
      const rebuild = spectrumStale;
      if (rebuild) init.set({ sim: simUniform(0) });
      update.set({ sim: simUniform(time) });
      frame.computePass({ label: 'fft-ocean' }, (pass) => {
        if (rebuild) pass.dispatch(init, SPECTRUM_GROUPS, SPECTRUM_GROUPS);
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
      if (nextDirection && (nextDirection[0] !== windDirection[0] || nextDirection[1] !== windDirection[1])) {
        windDirection = nextDirection;
        spectrumStale = true;
      }
      if (values.windSpeed !== undefined && values.windSpeed !== windSpeed) {
        windSpeed = values.windSpeed;
        spectrumStale = true;
      }
      if (values.amplitude !== undefined && values.amplitude !== amplitude) {
        amplitude = values.amplitude;
        spectrumStale = true;
      }
      if (values.patchSize !== undefined && values.patchSize !== patchSize) {
        patchSize = values.patchSize;
        spectrumStale = true;
      }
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

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`fft-ocean: ${name} must be a finite number of at least 0, got ${value}.`);
  }
}
