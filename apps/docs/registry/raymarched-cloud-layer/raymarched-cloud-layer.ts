/**
 * Raymarched cloud layer wiring: the four noise textures, the march pass and the target it writes.
 *
 * Source: A. Schneider and N. Vos, "The Real-Time Volumetric Cloudscapes of Horizon: Zero Dawn",
 * SIGGRAPH 2015 (Advances in Real-Time Rendering), with the multiple-scattering octaves of
 * M. Wrenninge, "Oz: The Great and Volumetric" (SIGGRAPH 2013). Extracted from
 * `apps/docs/registry/examples/atmosphere`, without its temporal accumulation.
 *
 * One `encode(frame, { time, camera })` puts this into the frame the experience owns, after
 * `sky.encode(frame)`:
 *
 *   compute pass x 4  shape 128^3, detail 32^3, weather 1024^2, curl 128^2, all rgba8unorm
 *                     (the first call only; they never change afterwards)
 *   render pass       march: one ray per texel of `view`, rgba16float, premultiplied radiance in rgb
 *                     and the layer's transmittance in a. The caller composes
 *                     `colour = behind * a + rgb`.
 *
 * The module never calls `frame()` or `frameLoop()`, never reads the clock, never presents and never
 * submits on its own: the dispatches go through `frame.computePass` and the march through
 * `frame.pass`. Every texel is marched every frame, so the picture for a given `time` and camera
 * does not depend on earlier calls.
 *
 * Units: the caller works in metres with y up and the sea at y = 0, like `sky-view-lut`; inside, the
 * march runs in kilometres with the planet centre at the origin and the eye at
 * `(0, groundRadius + max(y, 1) / 1000, 0)`. The camera's x and z only move the lookups
 * (`offsetX`, `offsetZ`), so the clouds parallax and the geometry never changes.
 */
import { compute, effect, sampler, target, texture } from 'vgpu';
import type { Compute, Effect, Frame, Gpu, Target, Texture } from 'vgpu';

import type { SkyViewLut } from '../sky-view-lut/sky-view-lut';
import { skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import curlNoiseShader from './passes/curl-noise.wgsl';
import detailNoiseShader from './passes/detail-noise.wgsl';
import marchShader from './passes/march.wgsl';
import shapeNoiseShader from './passes/shape-noise.wgsl';
import weatherMapShader from './passes/weather-map.wgsl';

type Vec3 = readonly [number, number, number];

export interface RaymarchedCloudLayerOptions {
  /**
   * The sky that lights the clouds: its sun direction, sun illuminance, ground radius and tables.
   * Required.
   */
  sky: SkyViewLut;
  /**
   * Size of the caller's output in pixels; the view target is this divided by `renderScale`.
   * Required.
   */
  size: readonly [number, number];
  /** Integer divisor of the output size, 1 to 4. Default 2 (a quarter of the pixels). */
  renderScale?: number;
  /** Multiplier on the weather's coverage, 0 to 1. 0 draws nothing. Default 0.45. */
  coverage?: number;
  /** Strength of the eroded, wispy edges, 0 (smooth billows) to 2. Default 1. */
  detail?: number;
  /** -1 flat stratus, 0 the weather's mix, +1 tall cumulus. Default 0. */
  type?: number;
  /** Any finite number: picks a different patch of the repeating weather. Default 0. */
  seed?: number;
}

/**
 * What `set` accepts; fields left out keep their value. `sky` is fixed at creation; `size` and
 * `renderScale` change through `resize`.
 */
export type RaymarchedCloudLayerValues = Partial<Pick<RaymarchedCloudLayerOptions, 'coverage' | 'detail' | 'type' | 'seed'>>;

export interface RaymarchedCloudLayerCamera {
  /** Eye position, metres, y up, sea level y = 0. y below 1 counts as 1. */
  position: Vec3;
  /**
   * Pixel ray = normalize(rayForward + ndc.x * rayRight + ndc.y * rayUp); rayRight and rayUp are
   * scaled by the field of view (`tan(fovY / 2) * aspect` and `tan(fovY / 2)`).
   */
  rayForward: Vec3;
  rayRight: Vec3;
  rayUp: Vec3;
}

export interface RaymarchedCloudLayer {
  /**
   * Adds the march (and, on the first call, the four noise passes) to `frame`, for the sky at
   * `time` seconds. Keep `time` below 1e7.
   *
   * Call it once per frame at the top level of the frame callback, after `sky.encode(frame)`. A
   * second call with the same frame throws. If the frame of the first call is discarded, the noise
   * is never generated and the clouds stay empty. Throws a `RangeError`, with nothing encoded, when
   * `time` or a camera number is not finite or `rayForward` is the zero vector.
   */
  encode(frame: Frame, values: { time: number; camera: RaymarchedCloudLayerCamera }): void;
  /**
   * Merges the values into the current ones and takes effect at the next `encode`. Throws a
   * `RangeError` that names the field and changes nothing when a value is not valid.
   */
  set(values: RaymarchedCloudLayerValues): void;
  /**
   * Resizes `view` to `[max(1, round(W / renderScale)), max(1, round(H / renderScale))]` for the
   * output size `[W, H]`. `renderScale` left out keeps the current one. The noise does not change.
   * Bind `clouds.view` again on your own effect after it.
   */
  resize(size: readonly [number, number], renderScale?: number): void;
  /**
   * Releases the view, the four noise textures, the kernels and the march. Calling it again does
   * nothing. Call it only after the frame that encoded this item has been submitted.
   */
  dispose(): void;
  /**
   * rgba16float, premultiplied rgb and the layer's transmittance in a. Written by `encode`: a pass
   * encoded after it in the same frame may sample it. Before the first `encode` it holds zeros,
   * which compose to black: do not sample it earlier.
   */
  readonly view: Target;
  /** Linear filtering, clamp to edge: for `view`. */
  readonly sampler: GPUSampler;
}

/** The value for a uniform of type `RaymarchedCloudLayerLayer` (see `raymarched-cloud-layer.wgsl`): 64 bytes, km. */
export interface RaymarchedCloudLayerLayerValue {
  bottom: number;
  top: number;
  coverage: number;
  density: number;
  shapeScale: number;
  detailScale: number;
  weatherScale: number;
  wind: number;
  detailStrength: number;
  groundRadius: number;
  curlStrength: number;
  detailLodDistance: number;
  typeBias: number;
  seed: number;
  offsetX: number;
  offsetZ: number;
}

/** The value for a uniform of type `RaymarchedCloudLayerRay` (see `raymarched-cloud-layer.wgsl`): 80 bytes. */
export interface RaymarchedCloudLayerRayValue {
  origin: [number, number, number];
  _pad0: number;
  rayForward: [number, number, number];
  _pad1: number;
  rayRight: [number, number, number];
  _pad2: number;
  rayUp: [number, number, number];
  _pad3: number;
  size: [number, number];
  _pad4: [number, number];
}

const PREFIX = 'raymarched-cloud-layer';
const VIEW_FORMAT = 'rgba16float' as const;
const NOISE_FORMAT = 'rgba8unorm' as const;
const NOISE_USAGE = ['texture_binding', 'storage_binding'] as const;

/** Sizes of the four noise textures. */
const SHAPE_SIZE = 128;
const DETAIL_SIZE = 32;
const WEATHER_SIZE = 1024;
const CURL_SIZE = 128;

const DEFAULT_RENDER_SCALE = 2;
const DEFAULT_COVERAGE = 0.45;
const DEFAULT_DETAIL = 1;
const DEFAULT_TYPE = 0;
const DEFAULT_SEED = 0;

/** The layer's fixed constants (`CLOUD_TUNING` of the example), km. */
const LAYER = {
  bottom: 1.6,
  top: 4.2,
  density: 1,
  shapeScale: 7,
  detailScale: 1.1,
  weatherScale: 80,
  detailLodDistance: 32,
  detailStrength: 1,
  curlStrength: 0.25,
  typeBias: 0.5,
  windSpeed: 0.03,
} as const;

/** The camera never goes below a metre: the sky's tables degenerate on the ground. */
const MIN_HEIGHT = 1;

interface State {
  coverage: number;
  detail: number;
  type: number;
  seed: number;
  renderScale: number;
}

type Destroyable = { destroy?: () => void };

/**
 * Creates the noise textures, the view and the passes, and compiles the four kernels and the march.
 * Resolves once they are compiled, so the first `encode` creates no pipeline inside a frame. It
 * encodes and submits nothing: the noise is generated by the first `encode`.
 */
export async function createRaymarchedCloudLayer(gpu: Gpu, options: RaymarchedCloudLayerOptions): Promise<RaymarchedCloudLayer> {
  // Validates before anything is allocated. `sky` is checked by `skyViewLutUniform`, whose own
  // error is the one a caller sees.
  const maxDimension = gpu.device.limits.maxTextureDimension2D;
  let state = resolveState(undefined, options);
  const outputSize = validateSize(options.size, maxDimension);
  const { sky } = options;
  const initialSky = skyViewLutUniform(sky);

  const effects: Effect[] = [];
  const kernels: Compute[] = [];
  const targets: Target[] = [];
  const textures: Texture[] = [];
  const releaseAll = () => release({ effects, kernels, targets, textures });

  // Samplers are cached by the gpu and shared; vgpu has no release call for them.
  const noiseSampler = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const viewSampler = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  let view: Target;
  let shapeKernel: Compute;
  let detailKernel: Compute;
  let weatherKernel: Compute;
  let curlKernel: Compute;
  let march: Effect;
  try {
    const shapeNoise = own(
      textures,
      texture(gpu, {
        kind: '3d',
        usage: [...NOISE_USAGE],
        size: [SHAPE_SIZE, SHAPE_SIZE, SHAPE_SIZE],
        format: NOISE_FORMAT,
        label: `${PREFIX}-shape`,
      }),
    );
    const detailNoise = own(
      textures,
      texture(gpu, {
        kind: '3d',
        usage: [...NOISE_USAGE],
        size: [DETAIL_SIZE, DETAIL_SIZE, DETAIL_SIZE],
        format: NOISE_FORMAT,
        label: `${PREFIX}-detail`,
      }),
    );
    const weatherMap = own(
      textures,
      texture(gpu, {
        kind: '2d',
        usage: [...NOISE_USAGE],
        size: [WEATHER_SIZE, WEATHER_SIZE],
        format: NOISE_FORMAT,
        label: `${PREFIX}-weather`,
      }),
    );
    const curlNoise = own(
      textures,
      texture(gpu, {
        kind: '2d',
        usage: [...NOISE_USAGE],
        size: [CURL_SIZE, CURL_SIZE],
        format: NOISE_FORMAT,
        label: `${PREFIX}-curl`,
      }),
    );
    view = own(targets, target(gpu, { size: viewSizeOf(outputSize, state.renderScale), format: VIEW_FORMAT, label: `${PREFIX}-view` }));

    shapeKernel = own(kernels, compute(gpu, shapeNoiseShader, { label: `${PREFIX}-shape-noise`, set: { shapeNoise } }));
    detailKernel = own(kernels, compute(gpu, detailNoiseShader, { label: `${PREFIX}-detail-noise`, set: { detailNoise } }));
    weatherKernel = own(kernels, compute(gpu, weatherMapShader, { label: `${PREFIX}-weather-map`, set: { weatherMap } }));
    curlKernel = own(kernels, compute(gpu, curlNoiseShader, { label: `${PREFIX}-curl-noise`, set: { curlNoise } }));
    march = own(
      effects,
      effect(gpu, marchShader, {
        label: `${PREFIX}-march`,
        set: {
          layer: layerValue(state, 0, 0, 0, initialSky.groundRadius),
          ray: rayValue(
            { position: [0, MIN_HEIGHT, 0], rayForward: [0, 0, -1], rayRight: [1, 0, 0], rayUp: [0, 1, 0] },
            initialSky.groundRadius,
            view.size,
          ),
          sky: initialSky,
          shapeNoise,
          detailNoise,
          weatherMap,
          curlNoise,
          noiseSampler,
          transmittance: sky.transmittance,
          skyView: sky.skyView,
          skySampler: sky.sampler,
        },
      }),
    );

    await Promise.all([
      shapeKernel.compile(),
      detailKernel.compile(),
      weatherKernel.compile(),
      curlKernel.compile(),
      march.compile(view),
    ]);
  } catch (error) {
    try {
      releaseAll();
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }

  /** Frames that already hold an `encode` of this item. */
  const encoded = new WeakSet<Frame>();
  let noiseEncoded = false;
  let disposed = false;

  function live(where: string): void {
    if (disposed) throw new Error(`${PREFIX}: ${where} called after dispose().`);
  }

  const instance: RaymarchedCloudLayer = {
    encode(frame, values) {
      live('encode');
      if (encoded.has(frame)) throw new Error(`${PREFIX}: encode called twice in one frame.`);
      validateEncode(values);
      const { time, camera } = values;
      // Read before anything is encoded: a disposed or foreign `sky` throws here and leaves the frame alone.
      const skyValue = skyViewLutUniform(sky);
      encoded.add(frame);

      if (!noiseEncoded) {
        frame.computePass({ label: `${PREFIX}-shape-noise` }, (pass) => {
          pass.dispatch(shapeKernel, SHAPE_SIZE / 4, SHAPE_SIZE / 4, SHAPE_SIZE / 4);
        });
        frame.computePass({ label: `${PREFIX}-detail-noise` }, (pass) => {
          pass.dispatch(detailKernel, DETAIL_SIZE / 4, DETAIL_SIZE / 4, DETAIL_SIZE / 4);
        });
        frame.computePass({ label: `${PREFIX}-weather-map` }, (pass) => {
          pass.dispatch(weatherKernel, WEATHER_SIZE / 8, WEATHER_SIZE / 8, 1);
        });
        frame.computePass({ label: `${PREFIX}-curl-noise` }, (pass) => {
          pass.dispatch(curlKernel, CURL_SIZE / 8, CURL_SIZE / 8, 1);
        });
        noiseEncoded = true;
      }

      march.set({
        sky: skyValue,
        layer: layerValue(state, time, camera.position[0], camera.position[2], skyValue.groundRadius),
        ray: rayValue(camera, skyValue.groundRadius, view.size),
      });
      frame.pass({ target: view, clear: [0, 0, 0, 1] }, march);
    },
    set(values) {
      live('set');
      // Validates the merged values before applying anything, so a bad value changes nothing. Only the four
      // fields are read: `renderScale` belongs to `resize`, and a JavaScript caller's extra field is ignored.
      const { coverage, detail, type, seed } = values;
      state = resolveState(state, { coverage, detail, type, seed });
    },
    resize(size, renderScale) {
      live('resize');
      const next = validateSize(size, maxDimension);
      const scale = renderScale === undefined ? state.renderScale : validateRenderScale(renderScale);
      view.resize(viewSizeOf(next, scale));
      state = { ...state, renderScale: scale };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
    },
    view,
    sampler: viewSampler,
  };
  return instance;
}

function own<T>(list: T[], item: T): T {
  list.push(item);
  return item;
}

function release(resources: { effects: Effect[]; kernels: Compute[]; targets: Target[]; textures: Texture[] }): void {
  for (const created of resources.kernels) created.dispose();
  for (const created of resources.effects) created.dispose();
  for (const created of resources.targets) {
    // The public `Target` type has no destroy; offscreen targets implement it. Fall back to the textures.
    const destroyable = created as Target & Destroyable;
    if (destroyable.destroy) destroyable.destroy();
    else for (const color of created.colors) color.destroy();
  }
  for (const created of resources.textures) created.destroy();
}

/** `[max(1, round(W / renderScale)), max(1, round(H / renderScale))]` for the output `[W, H]`. */
function viewSizeOf(size: readonly [number, number], renderScale: number): [number, number] {
  return [Math.max(1, Math.round(size[0] / renderScale)), Math.max(1, Math.round(size[1] / renderScale))];
}

/** The layer uniform for `state` at `time` seconds and the camera at (`x`, `z`) metres. */
function layerValue(
  state: State,
  time: number,
  x: number,
  z: number,
  groundRadius: number,
): RaymarchedCloudLayerLayerValue {
  return {
    bottom: LAYER.bottom,
    top: LAYER.top,
    coverage: state.coverage,
    density: LAYER.density,
    shapeScale: LAYER.shapeScale,
    detailScale: LAYER.detailScale,
    weatherScale: LAYER.weatherScale,
    wind: LAYER.windSpeed * time,
    detailStrength: LAYER.detailStrength * state.detail,
    groundRadius,
    curlStrength: LAYER.curlStrength * state.detail,
    detailLodDistance: LAYER.detailLodDistance,
    typeBias: LAYER.typeBias * state.type,
    seed: state.seed,
    offsetX: x / 1000,
    offsetZ: z / 1000,
  };
}

/** The ray uniform: the eye in km from the planet centre, and the view's size in texels. */
function rayValue(camera: RaymarchedCloudLayerCamera, groundRadius: number, viewSize: readonly [number, number]): RaymarchedCloudLayerRayValue {
  return {
    origin: [0, groundRadius + Math.max(camera.position[1], MIN_HEIGHT) / 1000, 0],
    _pad0: 0,
    rayForward: [...camera.rayForward],
    _pad1: 0,
    rayRight: [...camera.rayRight],
    _pad2: 0,
    rayUp: [...camera.rayUp],
    _pad3: 0,
    size: [viewSize[0], viewSize[1]],
    _pad4: [0, 0],
  };
}

function fieldError(field: string, expectation: string, received: unknown): never {
  throw new RangeError(`${PREFIX}: ${field} must be ${expectation}, received ${describe(received)}.`);
}

function describe(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(describe).join(', ')}]`;
  return String(value);
}

function checkRange(field: string, value: unknown, low: number, high: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) {
    fieldError(field, `a finite number from ${low} to ${high}`, value);
  }
  return value;
}

function validateRenderScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 4) {
    fieldError('renderScale', 'an integer from 1 to 4', value);
  }
  return value;
}

function validateSize(value: unknown, maxDimension: number): [number, number] {
  const valid =
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((side) => typeof side === 'number' && Number.isInteger(side) && side >= 1 && side <= maxDimension);
  if (!valid) fieldError('size', `two integers from 1 to ${maxDimension}`, value);
  return [value[0] as number, value[1] as number];
}

/**
 * The current state merged with `values`, validated as a whole. Without a current state, the
 * defaults fill what `values` leaves out. Throws a `RangeError` and returns nothing when any value
 * is not valid.
 */
function resolveState(current: State | undefined, values: RaymarchedCloudLayerValues & { renderScale?: number }): State {
  const coverage = values.coverage ?? current?.coverage ?? DEFAULT_COVERAGE;
  const detail = values.detail ?? current?.detail ?? DEFAULT_DETAIL;
  const type = values.type ?? current?.type ?? DEFAULT_TYPE;
  const seed = values.seed ?? current?.seed ?? DEFAULT_SEED;
  const renderScale = values.renderScale ?? current?.renderScale ?? DEFAULT_RENDER_SCALE;
  checkRange('coverage', coverage, 0, 1);
  checkRange('detail', detail, 0, 2);
  checkRange('type', type, -1, 1);
  if (typeof seed !== 'number' || !Number.isFinite(seed)) fieldError('seed', 'a finite number', seed);
  validateRenderScale(renderScale);
  return { coverage, detail, type, seed, renderScale };
}

function validateVec3(field: string, value: unknown): void {
  const valid = Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!valid) fieldError(field, 'three finite numbers', value);
}

function validateEncode(values: { time: number; camera: RaymarchedCloudLayerCamera }): void {
  const { time, camera } = values;
  if (typeof time !== 'number' || !Number.isFinite(time)) fieldError('time', 'a finite number', time);
  validateVec3('camera.position', camera.position);
  validateVec3('camera.rayForward', camera.rayForward);
  validateVec3('camera.rayRight', camera.rayRight);
  validateVec3('camera.rayUp', camera.rayUp);
  const [x, y, z] = camera.rayForward;
  if (x === 0 && y === 0 && z === 0) fieldError('camera.rayForward', 'not the zero vector', camera.rayForward);
}
