/**
 * Sky atmosphere wiring: the three lookup tables and the passes around `sky-atmosphere.wgsl`.
 *
 * Source: S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique",
 * EGSR 2020 (https://sebh.github.io/publications/egsr2020.pdf).
 *
 * One `encode(frame)` puts only the passes that are out of date into the frame the experience owns:
 *
 *   render pass    transmittance   256 x 64, rgba16float   (first call, and after a medium change)
 *   compute pass   multi-scatter   32 x 32, rgba16float    (same; reads the transmittance target
 *                                                           written earlier in the same frame)
 *   render pass    sky view        192 x 108, rgba16float  (above, and after a sun direction,
 *                                                           altitude or sun illuminance change)
 *
 * The module never calls `frame()` or `frameLoop()`, never reads the clock, never presents and never
 * submits on its own: the passes go through `frame.pass` and `frame.computePass`. It has no time
 * argument: the tables depend only on the values given to `set`.
 *
 * Units: the caller works in metres with y up (`altitude`); inside, kilometres with the planet
 * centre at the origin and the observer at (0, groundRadius + altitude / 1000, 0). `medium` keeps the
 * units of the paper (per km, km).
 */
import { compute, effect, sampler, target, texture } from 'vgpu';
import type { Compute, Effect, Frame, Gpu, Target, Texture } from 'vgpu';

import multiScatterShader from './passes/multiscatter-lut.wgsl';
import skyViewShader from './passes/sky-view-lut.wgsl';
import transmittanceShader from './passes/transmittance-lut.wgsl';

type Vec3 = readonly [number, number, number];

/** The medium, in the units of the paper: per km for scattering and absorption, km for lengths. */
export interface SkyAtmosphereMedium {
  /** Radius of the planet, km. Default 6360. */
  groundRadius: number;
  /** Radius of the top of the atmosphere, km. Default 6460. */
  atmosphereRadius: number;
  /** Rayleigh scattering at the ground, per km, per channel. Default [0.005802, 0.013558, 0.0331]. */
  rayleighScattering: Vec3;
  /** Height at which Rayleigh density falls to 1/e, km. Default 8. */
  rayleighScaleHeight: number;
  /** Mie scattering at the ground, per km. Default [0.003996, 0.003996, 0.003996]. */
  mieScattering: Vec3;
  /** Mie absorption at the ground, per km. Default [0.0044, 0.0044, 0.0044]. */
  mieAbsorption: Vec3;
  /** Height at which Mie density falls to 1/e, km. Default 1.2. */
  mieScaleHeight: number;
  /** Mie anisotropy, -0.99 to 0.99. Default 0.8. */
  mieG: number;
  /** Ozone absorption at the centre of its layer, per km. Default [0.00065, 0.001881, 0.000085]. */
  ozoneAbsorption: Vec3;
  /** Height of the middle of the ozone layer, km. Default 25. */
  ozoneCenter: number;
  /** Half the thickness of the ozone layer, km. Default 15. */
  ozoneWidth: number;
  /** Colour of the ground the light bounces off, 0 to 1. Default [0.3, 0.3, 0.3]. */
  groundAlbedo: Vec3;
}

export interface SkyAtmosphereOptions {
  /** From the observer towards the sun, y up. Normalised for you. Required. */
  sunDirection: readonly [number, number, number];
  /**
   * Height of the camera above the sea's rest level, metres. Below 1 is raised to 1. The item does
   * not read the camera. Default 2.
   */
  altitude?: number;
  /** Colour and strength of the sunlight. The sky is relative to it. Default [1, 1, 1]. */
  sunIlluminance?: readonly [number, number, number];
  /** Angular radius of the sun disc, radians. Default 0.004651 (0.2665 degrees). */
  sunAngularRadius?: number;
  /** Fields of the medium to change; the others keep the defaults. */
  medium?: Partial<SkyAtmosphereMedium>;
}

/** What `set` accepts: every field is optional and the ones left out keep their value. */
export type SkyAtmosphereValues = Partial<SkyAtmosphereOptions>;

export interface SkyAtmosphere {
  /**
   * Adds the passes that are out of date to `frame`: three after the first call and after a
   * medium change, the sky-view pass after a sun direction, altitude or sun illuminance change,
   * none when nothing changed. May be called every frame.
   *
   * Call it once per frame at the top level of the frame callback (not inside `frame.pass` or
   * `frame.computePass`), before the passes that sample the tables. If the frame is discarded
   * after `encode`, the tables it encoded are lost and are not rebuilt until a value changes.
   */
  encode(frame: Frame): void;
  /**
   * Merges the values into the current ones (`medium` field by field) and takes effect at the next
   * `encode`. Throws a `RangeError` that names the field and changes nothing when a value is not
   * valid. After it, set `skyAtmosphereUniform(sky)` on your own uniform again.
   */
  set(values: SkyAtmosphereValues): void;
  /**
   * Releases the three tables and the passes. Calling it again does nothing. Call it only after the
   * frame that encoded this item has been submitted.
   */
  dispose(): void;
  /** 256 x 64 rgba16float. Valid after the frame of the first `encode` is submitted. */
  readonly transmittance: Target;
  /** 32 x 32 rgba16float, usage `texture_binding` + `storage_binding`. Valid like `transmittance`. */
  readonly multiScatter: Texture;
  /** 192 x 108 rgba16float. Valid like `transmittance`. */
  readonly skyView: Target;
  /** Linear filtering, clamp to edge. */
  readonly sampler: GPUSampler;
}

/** The value for a uniform of type `SkyAtmosphere` (see `sky-atmosphere.wgsl`): 128 bytes. */
export interface SkyAtmosphereUniformValue {
  rayleighScattering: [number, number, number];
  rayleighScaleHeight: number;
  mieScattering: [number, number, number];
  mieScaleHeight: number;
  mieAbsorption: [number, number, number];
  mieG: number;
  ozoneAbsorption: [number, number, number];
  ozoneCenter: number;
  groundAlbedo: [number, number, number];
  ozoneWidth: number;
  sunIlluminance: [number, number, number];
  groundRadius: number;
  sunDirection: [number, number, number];
  atmosphereRadius: number;
  /** In km from the planet centre: `groundRadius + altitude / 1000`. */
  observerHeight: number;
  sunAngularRadius: number;
  _pad0: number;
  _pad1: number;
}

export const SKY_ATMOSPHERE_TRANSMITTANCE_SIZE = [256, 64] as const;
export const SKY_ATMOSPHERE_MULTI_SCATTER_SIZE = 32 as const;
export const SKY_ATMOSPHERE_SKY_VIEW_SIZE = [192, 108] as const;

const FORMAT = 'rgba16float' as const;
const PREFIX = 'sky-atmosphere';
/** The camera never goes below a metre: the table's horizon mapping degenerates on the ground. */
const MIN_ALTITUDE = 1;
const DEFAULT_ALTITUDE = 2;
const DEFAULT_SUN_ANGULAR_RADIUS = 0.004651;

const DEFAULT_MEDIUM: Readonly<SkyAtmosphereMedium> = {
  groundRadius: 6360,
  atmosphereRadius: 6460,
  rayleighScattering: [0.005802, 0.013558, 0.0331],
  rayleighScaleHeight: 8,
  mieScattering: [0.003996, 0.003996, 0.003996],
  mieAbsorption: [0.0044, 0.0044, 0.0044],
  mieScaleHeight: 1.2,
  mieG: 0.8,
  ozoneAbsorption: [0.00065, 0.001881, 0.000085],
  ozoneCenter: 25,
  ozoneWidth: 15,
  groundAlbedo: [0.3, 0.3, 0.3],
};

const MEDIUM_VEC3_FIELDS = ['rayleighScattering', 'mieScattering', 'mieAbsorption', 'ozoneAbsorption', 'groundAlbedo'] as const;
const MEDIUM_SCALAR_FIELDS = [
  'groundRadius',
  'atmosphereRadius',
  'rayleighScaleHeight',
  'mieScaleHeight',
  'mieG',
  'ozoneCenter',
  'ozoneWidth',
] as const;
/** Fields that must be at least 0, per channel. */
const NON_NEGATIVE_VEC3_FIELDS = MEDIUM_VEC3_FIELDS;
/** Fields that must be above 0. */
const POSITIVE_SCALAR_FIELDS = ['rayleighScaleHeight', 'mieScaleHeight', 'ozoneWidth'] as const;

/** The resolved values of one item: everything `set` can change, normalised. */
interface State {
  /** Unit vector. */
  sunDirection: [number, number, number];
  /** Metres, already raised to at least 1. */
  altitude: number;
  sunIlluminance: [number, number, number];
  sunAngularRadius: number;
  medium: SkyAtmosphereMedium;
}

/** The values the tables were last encoded with. */
interface Rendered {
  medium: SkyAtmosphereMedium;
  /** The sky-view pass reads `sunDirection.y` only: the table is relative to the sun's azimuth. */
  sunY: number;
  /** `observerHeight` as the shader sees it (f32, km): an altitude change under 0.49 m changes nothing. */
  observerHeight: number;
  sunIlluminance: [number, number, number];
}

/** Reads the current values of an item, for `skyAtmosphereUniform`. Not part of the interface. */
const readers = new WeakMap<object, () => SkyAtmosphereUniformValue>();

/**
 * Creates the three tables and compiles their pipelines. Resolves once the two render pipelines and
 * the compute pipeline are compiled, so the first `encode` creates none inside a frame.
 */
export async function createSkyAtmosphere(gpu: Gpu, options: SkyAtmosphereOptions): Promise<SkyAtmosphere> {
  let state = resolveState(undefined, options);

  const effects: Effect[] = [];
  const kernels: Compute[] = [];
  const targets: Target[] = [];
  const textures: Texture[] = [];
  const releaseAll = () => release({ effects, kernels, targets, textures });

  // The sampler is cached by the gpu and shared; vgpu has no release call for it.
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  let transmittance: Target;
  let multiScatter: Texture;
  let skyView: Target;
  let transmittancePass: Effect;
  let multiScatterPass: Compute;
  let skyViewPass: Effect;
  try {
    const uniform = uniformValue(state);
    transmittance = own(targets, target(gpu, { size: SKY_ATMOSPHERE_TRANSMITTANCE_SIZE, format: FORMAT, label: `${PREFIX}-transmittance` }));
    multiScatter = own(
      textures,
      texture(gpu, {
        kind: '2d',
        usage: ['texture_binding', 'storage_binding'],
        size: [SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, SKY_ATMOSPHERE_MULTI_SCATTER_SIZE],
        format: FORMAT,
        label: `${PREFIX}-multiscatter`,
      }),
    );
    skyView = own(targets, target(gpu, { size: SKY_ATMOSPHERE_SKY_VIEW_SIZE, format: FORMAT, label: `${PREFIX}-sky-view` }));

    transmittancePass = own(effects, effect(gpu, transmittanceShader, { label: `${PREFIX}-transmittance`, set: { sky: uniform } }));
    multiScatterPass = own(
      kernels,
      compute(gpu, multiScatterShader, {
        label: `${PREFIX}-multiscatter`,
        set: { sky: uniform, transmittance, samp, multiScatter },
      }),
    );
    skyViewPass = own(
      effects,
      effect(gpu, skyViewShader, {
        label: `${PREFIX}-sky-view`,
        set: { sky: uniform, transmittance, multiScatter, samp },
      }),
    );

    await Promise.all([transmittancePass.compile(transmittance), multiScatterPass.compile(), skyViewPass.compile(skyView)]);
  } catch (error) {
    try {
      releaseAll();
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }

  /** What the tables hold; undefined until the first encode. */
  let rendered: Rendered | undefined;
  let disposed = false;

  function live(where: string): void {
    if (disposed) throw new Error(`${PREFIX}: ${where} called after dispose(): the item was disposed.`);
  }

  const instance: SkyAtmosphere = {
    encode(frame) {
      live('encode');
      const mediumStale = rendered === undefined || !sameMedium(rendered.medium, state.medium);
      const skyViewStale =
        mediumStale ||
        rendered!.sunY !== state.sunDirection[1] ||
        rendered!.observerHeight !== observerHeightOf(state) ||
        !sameVec3(rendered!.sunIlluminance, state.sunIlluminance);
      if (!skyViewStale) return;

      const uniform = uniformValue(state);
      if (mediumStale) {
        transmittancePass.set({ sky: uniform });
        frame.pass(transmittance, transmittancePass);
        multiScatterPass.set({ sky: uniform });
        // One workgroup per texel; its 64 threads integrate the 64 directions.
        frame.computePass({ label: `${PREFIX}-multiscatter` }, (pass) => {
          pass.dispatch(multiScatterPass, SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, 1);
        });
      }
      skyViewPass.set({ sky: uniform });
      frame.pass(skyView, skyViewPass);
      rendered = {
        medium: cloneMedium(state.medium),
        sunY: state.sunDirection[1],
        observerHeight: observerHeightOf(state),
        sunIlluminance: [...state.sunIlluminance],
      };
    },
    set(values) {
      live('set');
      // Validates the merged values before applying anything, so a bad value changes nothing.
      state = resolveState(state, values);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
    },
    transmittance,
    multiScatter,
    skyView,
    sampler: samp,
  };
  readers.set(instance, () => {
    live('skyAtmosphereUniform');
    return uniformValue(state);
  });
  return instance;
}

/**
 * The value for a uniform of type `SkyAtmosphere` (see `sky-atmosphere.wgsl`) at the item's current
 * values, as a new plain object. Call it again and `set` it on your uniform after every `sky.set(...)`:
 * nothing detects a stale one.
 */
export function skyAtmosphereUniform(sky: SkyAtmosphere): SkyAtmosphereUniformValue {
  const read = readers.get(sky);
  if (!read) throw new Error(`${PREFIX}: skyAtmosphereUniform needs an item made by createSkyAtmosphere.`);
  return read();
}

function own<T>(list: T[], item: T): T {
  list.push(item);
  return item;
}

type Destroyable = { destroy?: () => void };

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

/** The observer's distance from the planet centre in km, rounded to f32 like the uniform the shader reads. */
function observerHeightOf(state: State): number {
  return Math.fround(state.medium.groundRadius + state.altitude / 1000);
}

function uniformValue(state: State): SkyAtmosphereUniformValue {
  const { medium } = state;
  return {
    rayleighScattering: [...medium.rayleighScattering],
    rayleighScaleHeight: medium.rayleighScaleHeight,
    mieScattering: [...medium.mieScattering],
    mieScaleHeight: medium.mieScaleHeight,
    mieAbsorption: [...medium.mieAbsorption],
    mieG: medium.mieG,
    ozoneAbsorption: [...medium.ozoneAbsorption],
    ozoneCenter: medium.ozoneCenter,
    groundAlbedo: [...medium.groundAlbedo],
    ozoneWidth: medium.ozoneWidth,
    sunIlluminance: [...state.sunIlluminance],
    groundRadius: medium.groundRadius,
    sunDirection: [...state.sunDirection],
    atmosphereRadius: medium.atmosphereRadius,
    observerHeight: medium.groundRadius + state.altitude / 1000,
    sunAngularRadius: state.sunAngularRadius,
    _pad0: 0,
    _pad1: 0,
  };
}

/**
 * The current state merged with `values` (`medium` field by field), normalised and validated as a
 * whole. Without a current state, the defaults fill what `values` leaves out. Throws a `RangeError`
 * and returns nothing when any value is not valid.
 */
function resolveState(current: State | undefined, values: SkyAtmosphereValues): State {
  // Only a new direction is normalised: normalising the stored unit vector again could move it by
  // one rounding error and make `set({})` look like a sun change.
  if (values.sunDirection === undefined && current === undefined) fieldError('sunDirection', 'is required', undefined);
  const sunDirection = values.sunDirection === undefined ? current!.sunDirection : normalizeDirection(values.sunDirection);
  const medium = cloneMedium(current?.medium ?? DEFAULT_MEDIUM);
  for (const [key, value] of Object.entries(values.medium ?? {})) {
    if (value === undefined) continue;
    if (!(key in DEFAULT_MEDIUM)) fieldError(`medium.${key}`, 'is not a field of the medium', value);
    (medium as unknown as Record<string, unknown>)[key] = Array.isArray(value) ? [...value] : value;
  }
  const next: State = {
    sunDirection: [...sunDirection],
    altitude: checkAltitude(values.altitude ?? current?.altitude ?? DEFAULT_ALTITUDE),
    sunIlluminance: checkVec3('sunIlluminance', values.sunIlluminance ?? current?.sunIlluminance ?? [1, 1, 1]),
    sunAngularRadius: values.sunAngularRadius ?? current?.sunAngularRadius ?? DEFAULT_SUN_ANGULAR_RADIUS,
    medium: checkMedium(medium),
  };
  assertFiniteNumber('sunAngularRadius', next.sunAngularRadius);
  if (!(next.sunAngularRadius > 0 && next.sunAngularRadius <= 0.1)) {
    fieldError('sunAngularRadius', 'must be above 0 and at most 0.1 radians', next.sunAngularRadius);
  }
  for (const [index, channel] of next.sunIlluminance.entries()) {
    if (channel < 0) fieldError(`sunIlluminance[${index}]`, 'must be at least 0', channel);
  }
  const top = (next.medium.atmosphereRadius - next.medium.groundRadius) * 1000;
  if (next.altitude >= top) {
    fieldError('altitude', `must be below the top of the atmosphere, ${top} m above the ground`, next.altitude);
  }
  return next;
}

function checkMedium(medium: SkyAtmosphereMedium): SkyAtmosphereMedium {
  for (const key of MEDIUM_SCALAR_FIELDS) assertFiniteNumber(`medium.${key}`, medium[key]);
  for (const key of MEDIUM_VEC3_FIELDS) checkVec3(`medium.${key}`, medium[key]);
  if (medium.groundRadius <= 0) fieldError('medium.groundRadius', 'must be above 0', medium.groundRadius);
  if (medium.atmosphereRadius <= medium.groundRadius) {
    fieldError('medium.atmosphereRadius', `must be above groundRadius (${medium.groundRadius})`, medium.atmosphereRadius);
  }
  for (const key of POSITIVE_SCALAR_FIELDS) {
    if (medium[key] <= 0) fieldError(`medium.${key}`, 'must be above 0', medium[key]);
  }
  if (medium.mieG < -0.99 || medium.mieG > 0.99) fieldError('medium.mieG', 'must be from -0.99 to 0.99', medium.mieG);
  for (const key of NON_NEGATIVE_VEC3_FIELDS) {
    for (const [index, channel] of medium[key].entries()) {
      if (channel < 0) fieldError(`medium.${key}[${index}]`, 'must be at least 0', channel);
    }
  }
  return medium;
}

function checkAltitude(altitude: number): number {
  assertFiniteNumber('altitude', altitude);
  return Math.max(MIN_ALTITUDE, altitude);
}

function checkVec3(name: string, value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) fieldError(name, 'must be an array of 3 numbers', value);
  const vector = value as number[];
  for (const [index, channel] of vector.entries()) assertFiniteNumber(`${name}[${index}]`, channel);
  return [vector[0]!, vector[1]!, vector[2]!];
}

function normalizeDirection(direction: readonly number[]): [number, number, number] {
  const [x, y, z] = checkVec3('sunDirection', direction);
  const length = Math.hypot(x, y, z);
  if (!Number.isFinite(length) || length === 0) {
    fieldError('sunDirection', 'must have a length above 0', [x, y, z]);
  }
  return [x / length, y / length, z / length];
}

function assertFiniteNumber(name: string, value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fieldError(name, 'must be a finite number', value);
}

function fieldError(field: string, rule: string, got: unknown): never {
  const shown = Array.isArray(got) ? `[${got.join(', ')}]` : String(got);
  throw new RangeError(`${PREFIX}: ${field} ${rule}${got === undefined ? '' : `, got ${shown}`}.`);
}

function cloneMedium(medium: Readonly<SkyAtmosphereMedium>): SkyAtmosphereMedium {
  return {
    ...medium,
    rayleighScattering: [...medium.rayleighScattering],
    mieScattering: [...medium.mieScattering],
    mieAbsorption: [...medium.mieAbsorption],
    ozoneAbsorption: [...medium.ozoneAbsorption],
    groundAlbedo: [...medium.groundAlbedo],
  };
}

function sameVec3(a: Vec3, b: Vec3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function sameMedium(a: SkyAtmosphereMedium, b: SkyAtmosphereMedium): boolean {
  return (
    MEDIUM_SCALAR_FIELDS.every((key) => a[key] === b[key]) &&
    MEDIUM_VEC3_FIELDS.every((key) => sameVec3(a[key], b[key]))
  );
}
