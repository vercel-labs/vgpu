/**
 * Volumetric fog in froxels: two compute passes fill a W x H x D `rgba16float` volume aligned with the
 * camera, holding the fog's light (rgb) and the fraction let through (a) from the camera to each depth
 * slice, with the sun's shafts from a shadow map the caller renders. The sun's colour and the sky's light
 * come from a sky-view-lut item, which the caller encodes first in the same frame.
 *
 *   const fog = await createFroxelVolumetricFog(gpu, { sky, camera, shadow: { map: sunDepth, viewProjection } });
 *   frameLoop(gpu, (frame) => {
 *     fog.set({ camera });                 // when the camera moves
 *     frame.pass(sunDepth, occluders);     // the caller's shadow map, before the fog
 *     sky.encode(frame); fog.encode(frame);
 *     // the caller's shader: froxelVolumetricFogSample(grid, integrated, samp, uv, metres)
 *   });
 *
 * Costs: inject, W x H x D threads (one filtered shadow comparison; the sky's 6 lookups are read once per workgroup of 64); integrate,
 * W x H threads of D steps; two volumes of W x H x D x 8 bytes (2.25 MiB at the default 64 x 36 x 64).
 */
import { compute, sampler, target, texture, type Frame, type Gpu, type Target, type Texture } from 'vgpu';

import { skyViewLutUniform, type SkyViewLut } from '../sky-view-lut/sky-view-lut';
import injectShader from './passes/froxel-volumetric-fog-inject.wgsl';
import integrateShader from './passes/froxel-volumetric-fog-integrate.wgsl';

export type Vec3 = [number, number, number];

const PREFIX = 'froxelVolumetricFog';

/** The camera the fog is laid over. World axes in metres, y up. */
export interface FroxelVolumetricFogCamera {
  position: readonly [number, number, number];
  /** Normalised here. */
  forward: readonly [number, number, number];
  /** Made perpendicular to `forward` here; must not be parallel to it. */
  up: readonly [number, number, number];
  /** Vertical field of view, radians, between 0 and pi. */
  verticalFov: number;
  /** Width / height of the picture. */
  aspect: number;
}

export interface FroxelVolumetricFogMediumOptions {
  /** Fraction of the extinction that scatters, per channel, 0 to 1. Default [0.9, 0.9, 0.9]. */
  albedo: readonly [number, number, number];
  /** Extinction per metre at and below `baseHeight`. Default 0.02 (visibility about 150 m). */
  density: number;
  /** Height in metres under which the fog is uniform. Default 0. */
  baseHeight: number;
  /** Metres over which the density falls by e above `baseHeight`. Default 15. */
  falloff: number;
  /** Henyey-Greenstein g, -0.95 to 0.95: 0 scatters evenly, towards 1 forward. Default 0.6. */
  anisotropy: number;
  /** Scale of the sky's light. Default 1. */
  ambient: number;
  /** Scale of the sun's light. Default 1. */
  sun: number;
}

export interface FroxelVolumetricFogShadowOptions {
  /** A depth target rendered from the sun, cleared to 1. */
  map: Target;
  /** World to the map's clip space (x, y in -1..1, z in 0..1, smaller nearer the sun), column-major. */
  viewProjection: readonly number[];
  /** Subtracted from a point's depth before the comparison. Default 0.002. */
  bias?: number;
}

export interface FroxelVolumetricFogOptions {
  sky: SkyViewLut;
  camera: FroxelVolumetricFogCamera;
  medium?: Partial<FroxelVolumetricFogMediumOptions>;
  /** Without one everything is lit: no shafts. */
  shadow?: FroxelVolumetricFogShadowOptions;
  /** Metres along a ray the volume covers. Default 150. */
  maxDistance?: number;
  /** Cells across, down and in depth, each 4 to 256. Default [64, 36, 64]. */
  size?: readonly [number, number, number];
}

export interface FroxelVolumetricFogValues {
  camera?: FroxelVolumetricFogCamera;
  medium?: Partial<FroxelVolumetricFogMediumOptions>;
  /** `null` removes the shadow map. */
  shadow?: FroxelVolumetricFogShadowOptions | null;
  maxDistance?: number;
}

export interface FroxelVolumetricFog {
  /** Adds the two passes. Call it after the sky's `encode` and after the shadow map is drawn, in the same frame. */
  encode(frame: Frame): void;
  /** Changes values; throws a `RangeError` naming the field and changes nothing on a bad one. */
  set(values: FroxelVolumetricFogValues): void;
  dispose(): void;
  /** rgb: the fog's light from the camera to each slice; a: the fraction let through. */
  readonly integrated: Texture;
  /** Linear, clamp-to-edge: what `froxelVolumetricFogSample` expects. */
  readonly sampler: GPUSampler;
  /** The comparison sampler (less-equal, linear) that `froxelVolumetricFogShadowAt` expects. */
  readonly shadowSampler: GPUSampler;
  readonly size: readonly [number, number, number];
}

export interface FroxelVolumetricFogGridValue {
  position: Vec3; tanHalfFov: number;
  forward: Vec3; aspect: number;
  right: Vec3; maxDistance: number;
  up: Vec3; _pad0: number;
  size: Vec3; _pad1: number;
}

export interface FroxelVolumetricFogMediumValue {
  albedo: Vec3; density: number;
  baseHeight: number; falloff: number; anisotropy: number; ambient: number;
  sun: number; _pad0: number; _pad1: number; _pad2: number;
}

export interface FroxelVolumetricFogShadowValue {
  viewProjection: number[];
  enabled: number; bias: number; _pad0: number; _pad1: number;
}

export const FROXEL_VOLUMETRIC_FOG_DEFAULTS = Object.freeze({
  medium: Object.freeze({ albedo: Object.freeze([0.9, 0.9, 0.9]), density: 0.02, baseHeight: 0, falloff: 15, anisotropy: 0.6, ambient: 1, sun: 1 }) as Readonly<FroxelVolumetricFogMediumOptions>,
  maxDistance: 150,
  size: Object.freeze([64, 36, 64]) as readonly [number, number, number],
  bias: 0.002,
});

const fail = (field: string, rule: string, got?: unknown): never => {
  throw new RangeError(`${PREFIX}: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
};

function finite(field: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(field, 'must be a finite number', value);
  return value as number;
}

function vector(field: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) fail(field, 'must be three numbers', value);
  const v = (value as unknown[]).map((x, i) => finite(`${field}[${i}]`, x));
  return [v[0]!, v[1]!, v[2]!];
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

function checkSize(value: unknown): Vec3 {
  const size = vector('size', value);
  size.forEach((n, i) => {
    if (!Number.isInteger(n) || n < 4 || n > 256) fail(`size[${i}]`, 'must be an integer from 4 to 256', n);
  });
  return size;
}

/** The `FroxelVolumetricFogGrid` uniform for a camera. Validates; does not need a GPU. */
export function froxelVolumetricFogGridValue(
  camera: FroxelVolumetricFogCamera,
  maxDistance: number = FROXEL_VOLUMETRIC_FOG_DEFAULTS.maxDistance,
  size: readonly [number, number, number] = FROXEL_VOLUMETRIC_FOG_DEFAULTS.size,
): FroxelVolumetricFogGridValue {
  if (typeof camera !== 'object' || camera === null) fail('camera', 'must be an object', camera);
  const position = vector('camera.position', camera.position);
  const forwardRaw = vector('camera.forward', camera.forward);
  const upRaw = vector('camera.up', camera.up);
  if (!(Math.hypot(...forwardRaw) > 1e-9)) fail('camera.forward', 'must not be zero', camera.forward);
  const forward = unit(forwardRaw);
  const side = cross(forward, upRaw);
  if (!(Math.hypot(...side) > 1e-6 * Math.max(Math.hypot(...upRaw), 1e-30))) fail('camera.up', 'must not be zero or parallel to camera.forward', camera.up);
  const right = unit(side);
  const up = cross(right, forward);
  const fov = finite('camera.verticalFov', camera.verticalFov);
  if (!(fov > 0 && fov < Math.PI)) fail('camera.verticalFov', 'must be between 0 and pi radians', fov);
  const aspect = finite('camera.aspect', camera.aspect);
  if (!(aspect > 0)) fail('camera.aspect', 'must be above 0', aspect);
  const distance = finite('maxDistance', maxDistance);
  if (!(distance > 0)) fail('maxDistance', 'must be above 0', distance);
  return { position, tanHalfFov: Math.tan(fov / 2), forward, aspect, right, maxDistance: distance, up, _pad0: 0, size: checkSize(size), _pad1: 0 };
}

/** The `FroxelVolumetricFogMedium` uniform: the defaults overridden by `options`. Validates. */
export function froxelVolumetricFogMediumValue(options: Partial<FroxelVolumetricFogMediumOptions> = {}): FroxelVolumetricFogMediumValue {
  const d = FROXEL_VOLUMETRIC_FOG_DEFAULTS.medium;
  const albedo = vector('medium.albedo', options.albedo ?? d.albedo);
  albedo.forEach((a, i) => {
    if (a < 0 || a > 1) fail(`medium.albedo[${i}]`, 'must be between 0 and 1', a);
  });
  const density = finite('medium.density', options.density ?? d.density);
  if (density < 0) fail('medium.density', 'must not be negative', density);
  const baseHeight = finite('medium.baseHeight', options.baseHeight ?? d.baseHeight);
  const falloff = finite('medium.falloff', options.falloff ?? d.falloff);
  if (!(falloff > 0)) fail('medium.falloff', 'must be above 0', falloff);
  const anisotropy = finite('medium.anisotropy', options.anisotropy ?? d.anisotropy);
  if (Math.abs(anisotropy) > 0.95) fail('medium.anisotropy', 'must be between -0.95 and 0.95', anisotropy);
  const ambient = finite('medium.ambient', options.ambient ?? d.ambient);
  const sun = finite('medium.sun', options.sun ?? d.sun);
  if (ambient < 0) fail('medium.ambient', 'must not be negative', ambient);
  if (sun < 0) fail('medium.sun', 'must not be negative', sun);
  return { albedo, density, baseHeight, falloff, anisotropy, ambient, sun, _pad0: 0, _pad1: 0, _pad2: 0 };
}

/** The `FroxelVolumetricFogShadow` uniform; `undefined` gives a disabled one. Validates. */
export function froxelVolumetricFogShadowValue(options?: Omit<FroxelVolumetricFogShadowOptions, 'map'>): FroxelVolumetricFogShadowValue {
  if (!options) return { viewProjection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], enabled: 0, bias: 0, _pad0: 0, _pad1: 0 };
  const m = options.viewProjection;
  if (!Array.isArray(m) && !(ArrayBuffer.isView(m) && 'length' in m)) fail('shadow.viewProjection', 'must be 16 numbers', m);
  if ((m as readonly number[]).length !== 16) fail('shadow.viewProjection', 'must be 16 numbers', (m as readonly number[]).length);
  const matrix = Array.from(m as readonly number[], (v, i) => finite(`shadow.viewProjection[${i}]`, v));
  const bias = finite('shadow.bias', options.bias ?? FROXEL_VOLUMETRIC_FOG_DEFAULTS.bias);
  return { viewProjection: matrix, enabled: 1, bias, _pad0: 0, _pad1: 0 };
}

const readers = new WeakMap<object, () => FroxelVolumetricFogGridValue>();

/**
 * Creates the two volumes and compiles both passes. Throws a `RangeError` naming the field on a bad
 * option; releases what it made when a compile fails.
 */
export async function createFroxelVolumetricFog(gpu: Gpu, options: FroxelVolumetricFogOptions): Promise<FroxelVolumetricFog> {
  if (typeof options !== 'object' || options === null || typeof options.sky !== 'object' || options.sky === null) fail('sky', 'must be a sky-view-lut item');
  const size = checkSize(options.size ?? FROXEL_VOLUMETRIC_FOG_DEFAULTS.size);
  let camera = options.camera;
  let maxDistance = options.maxDistance ?? FROXEL_VOLUMETRIC_FOG_DEFAULTS.maxDistance;
  let grid = froxelVolumetricFogGridValue(camera, maxDistance, size as [number, number, number]);
  let mediumOptions = { ...options.medium };
  let medium = froxelVolumetricFogMediumValue(mediumOptions);
  let shadowOptions = options.shadow;
  let shadow = froxelVolumetricFogShadowValue(shadowOptions);
  if (shadowOptions && !(shadowOptions.map as Target & { depth?: unknown }).depth) fail('shadow.map', 'must be a target with a depth attachment');
  const sky = options.sky;
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  const shadowSampler = sampler(gpu, { compare: 'less-equal', minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const volume = (label: string) => texture(gpu, { kind: '3d', usage: ['texture_binding', 'storage_binding'], size, format: 'rgba16float', label: `${PREFIX}-${label}` });
  const owned: { textures: Texture[]; targets: Target[] } = { textures: [], targets: [] };
  let inject: ReturnType<typeof compute>;
  let integrate: ReturnType<typeof compute>;
  try {
    owned.textures.push(volume('injected'), volume('integrated'));
    // Bound when there is no shadow map; never read (`enabled` is 0).
    owned.targets.push(target(gpu, { size: [1, 1], format: 'r8unorm', depth: 'depth32float', label: `${PREFIX}-no-shadow` }));
    inject = compute(gpu, injectShader, {
      label: `${PREFIX}-inject`,
      set: {
        grid,
        medium,
        shadow,
        sky: skyViewLutUniform(sky),
        transmittance: sky.transmittance,
        skyView: sky.skyView,
        samp: sky.sampler,
        shadowMap: shadowOptions?.map ?? owned.targets[0]!,
        injected: owned.textures[0]!,
        shadowCompare: shadowSampler,
      },
    });
    integrate = compute(gpu, integrateShader, { label: `${PREFIX}-integrate`, set: { grid, injected: owned.textures[0]!, integrated: owned.textures[1]! } });
    await Promise.all([inject.compile(), integrate.compile()]);
  } catch (error) {
    for (const t of owned.textures) t.destroy();
    for (const t of owned.targets) (t as Target & { destroy?: () => void }).destroy?.();
    throw error;
  }
  let disposed = false;
  const live = (where: string) => {
    if (disposed) throw new Error(`${PREFIX}: ${where} called after dispose().`);
  };
  const instance: FroxelVolumetricFog = {
    encode(frame) {
      live('encode');
      inject.set({ grid, medium, shadow, sky: skyViewLutUniform(sky), shadowMap: shadowOptions?.map ?? owned.targets[0]! });
      integrate.set({ grid });
      frame.computePass({ label: `${PREFIX}-inject` }, (pass) => {
        pass.dispatch(inject, Math.ceil(size[0] / 4), Math.ceil(size[1] / 4), Math.ceil(size[2] / 4));
      });
      frame.computePass({ label: `${PREFIX}-integrate` }, (pass) => {
        pass.dispatch(integrate, Math.ceil(size[0] / 8), Math.ceil(size[1] / 8), 1);
      });
    },
    set(values) {
      live('set');
      // Everything is validated before anything changes.
      const nextCamera = values.camera ?? camera;
      const nextDistance = values.maxDistance ?? maxDistance;
      const nextGrid = froxelVolumetricFogGridValue(nextCamera, nextDistance, size as [number, number, number]);
      const nextMediumOptions = { ...mediumOptions, ...values.medium };
      const nextMedium = froxelVolumetricFogMediumValue(nextMediumOptions);
      const nextShadowOptions = values.shadow === undefined ? shadowOptions : values.shadow ?? undefined;
      const nextShadow = froxelVolumetricFogShadowValue(nextShadowOptions);
      if (nextShadowOptions && !(nextShadowOptions.map as Target & { depth?: unknown }).depth) fail('shadow.map', 'must be a target with a depth attachment');
      camera = nextCamera;
      maxDistance = nextDistance;
      grid = nextGrid;
      mediumOptions = nextMediumOptions;
      medium = nextMedium;
      shadowOptions = nextShadowOptions;
      shadow = nextShadow;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      inject.dispose();
      integrate.dispose();
      for (const t of owned.textures) t.destroy();
      for (const t of owned.targets) (t as Target & { destroy?: () => void }).destroy?.();
    },
    integrated: owned.textures[1]!,
    sampler: samp,
    shadowSampler,
    size: size as [number, number, number],
  };
  readers.set(instance, () => {
    live('froxelVolumetricFogUniform');
    return { ...grid, position: [...grid.position], forward: [...grid.forward], right: [...grid.right], up: [...grid.up], size: [...grid.size] };
  });
  return instance;
}

/** The value for a uniform of type `FroxelVolumetricFogGrid` at the fog's current camera, a new object. */
export function froxelVolumetricFogUniform(fog: FroxelVolumetricFog): FroxelVolumetricFogGridValue {
  const read = readers.get(fog);
  if (!read) throw new TypeError(`${PREFIX}Uniform: not a fog made by createFroxelVolumetricFog.`);
  return read();
}
