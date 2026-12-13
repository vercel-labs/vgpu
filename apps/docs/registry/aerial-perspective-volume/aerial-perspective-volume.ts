/**
 * The aerial-perspective volume: two W x H x D `rgba16float` 3D textures, the light the air adds
 * (`inscatter`) and the fraction of a surface's light it lets through (`transmittance`), for the camera
 * rays of a picture and distances up to `maxDistance` metres. It reads the air and the tables of a
 * sky-view-lut item; the caller encodes that item first in the same frame.
 *
 *   const volume = await createAerialPerspectiveVolume(gpu, { sky, camera });
 *   frameLoop(gpu, (frame) => {
 *     volume.set({ camera });            // when the camera turns or the picture's aspect changes
 *     sky.encode(frame);                 // first: the volume reads its tables
 *     volume.encode(frame);              // one compute pass
 *     // the caller's shader: aerialPerspectiveVolumeSample(...) with aerialPerspectiveVolumeUniform(volume)
 *   });
 *
 * Costs: one compute pass of W x H threads, each D midpoint steps of two table reads; two textures of
 * W x H x D x 8 bytes (512 KiB at 32^3). The volume follows the sky's observer: keep the sky's
 * `altitude` at the camera's height, as for the sky itself.
 */
import { compute, sampler, texture, type Frame, type Gpu, type Texture } from 'vgpu';

import { skyViewLutUniform, type SkyViewLut } from '../sky-view-lut/sky-view-lut';
import volumeShader from './passes/aerial-perspective-volume.wgsl';

export type Vec3 = [number, number, number];

const PREFIX = 'aerialPerspectiveVolume';

/** The camera the volume is laid over. Directions in world axes, y up. */
export interface AerialPerspectiveVolumeCamera {
  /** Where the camera looks; normalised here. */
  forward: readonly [number, number, number];
  /** Roughly up; made perpendicular to `forward` here. Must not be parallel to it. */
  up: readonly [number, number, number];
  /** Vertical field of view, radians, between 0 and pi. */
  verticalFov: number;
  /** Width / height of the picture. */
  aspect: number;
}

export interface AerialPerspectiveVolumeOptions {
  /** The sky whose air and tables the volume reads. */
  sky: SkyViewLut;
  camera: AerialPerspectiveVolumeCamera;
  /** Metres along a ray the volume covers. Default 64 000. */
  maxDistance?: number;
  /** Texels in x, y and z, each 4 to 256. Default [32, 32, 32]. */
  size?: readonly [number, number, number];
}

export type AerialPerspectiveVolumeValues = Partial<Pick<AerialPerspectiveVolumeOptions, 'camera' | 'maxDistance'>>;

export interface AerialPerspectiveVolume {
  /** Adds the volume pass to `frame`. Call it after the sky's `encode` of the same frame. */
  encode(frame: Frame): void;
  /** Changes the camera or the distance. Throws a `RangeError` naming the field and changes nothing on a bad value. */
  set(values: AerialPerspectiveVolumeValues): void;
  /** Frees the two textures. */
  dispose(): void;
  /** Light added by the air, linear, relative to the sky's `sunIlluminance`. */
  readonly inscatter: Texture;
  /** Fraction of a surface's light let through, per channel, 0 to 1. */
  readonly transmittance: Texture;
  /** Linear, clamp-to-edge: what `aerialPerspectiveVolumeSample` expects. */
  readonly sampler: GPUSampler;
  readonly size: readonly [number, number, number];
}

/** The value `set()` accepts for a uniform of type `AerialPerspectiveVolume` (64 bytes). */
export interface AerialPerspectiveVolumeValue {
  forward: Vec3;
  tanHalfFov: number;
  right: Vec3;
  aspect: number;
  up: Vec3;
  maxDistance: number;
  size: Vec3;
  _pad0: number;
}

export const AERIAL_PERSPECTIVE_VOLUME_DEFAULTS = Object.freeze({
  maxDistance: 64_000,
  size: Object.freeze([32, 32, 32]) as readonly [number, number, number],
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
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface State {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  tanHalfFov: number;
  aspect: number;
  maxDistance: number;
}

/** Validates a whole camera and distance; throws before anything changes. */
function resolveState(camera: AerialPerspectiveVolumeCamera, maxDistanceOption: number): State {
  if (typeof camera !== 'object' || camera === null) fail('camera', 'must be an object', camera);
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
  const maxDistance = finite('maxDistance', maxDistanceOption);
  if (!(maxDistance > 0)) fail('maxDistance', 'must be above 0', maxDistance);
  return { forward, right, up, tanHalfFov: Math.tan(fov / 2), aspect, maxDistance };
}

function checkSize(value: unknown): [number, number, number] {
  const size = vector('size', value);
  size.forEach((n, i) => {
    if (!Number.isInteger(n) || n < 4 || n > 256) fail(`size[${i}]`, 'must be an integer from 4 to 256', n);
  });
  return size;
}

const readers = new WeakMap<object, () => AerialPerspectiveVolumeValue>();

/**
 * Creates the two textures and compiles the volume pass. Throws a `RangeError` naming the field on a
 * bad option, and releases what it made when the compile fails.
 */
export async function createAerialPerspectiveVolume(gpu: Gpu, options: AerialPerspectiveVolumeOptions): Promise<AerialPerspectiveVolume> {
  if (typeof options !== 'object' || options === null || typeof options.sky !== 'object' || options.sky === null) fail('sky', 'must be a sky-view-lut item');
  const size = checkSize(options.size ?? AERIAL_PERSPECTIVE_VOLUME_DEFAULTS.size);
  let state = resolveState(options.camera, options.maxDistance ?? AERIAL_PERSPECTIVE_VOLUME_DEFAULTS.maxDistance);
  const sky = options.sky;
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  const made = (label: string) =>
    texture(gpu, { kind: '3d', usage: ['texture_binding', 'storage_binding'], size, format: 'rgba16float', label: `${PREFIX}-${label}` });
  const textures: Texture[] = [];
  const value = (): AerialPerspectiveVolumeValue => ({
    forward: [...state.forward],
    tanHalfFov: state.tanHalfFov,
    right: [...state.right],
    aspect: state.aspect,
    up: [...state.up],
    maxDistance: state.maxDistance,
    size: [...size],
    _pad0: 0,
  });
  let kernel: ReturnType<typeof compute>;
  try {
    textures.push(made('inscatter'), made('transmittance'));
    kernel = compute(gpu, volumeShader, {
      label: `${PREFIX}-pass`,
      set: {
        sky: skyViewLutUniform(sky),
        volume: value(),
        transmittanceTable: sky.transmittance,
        multiScatterTable: sky.multiScatter,
        samp: sky.sampler,
        inscatterVolume: textures[0]!,
        transmittanceVolume: textures[1]!,
      },
    });
    await kernel.compile();
  } catch (error) {
    for (const t of textures) t.destroy();
    throw error;
  }
  let disposed = false;
  const live = (where: string) => {
    if (disposed) throw new Error(`${PREFIX}: ${where} called after dispose().`);
  };
  const instance: AerialPerspectiveVolume = {
    encode(frame) {
      live('encode');
      kernel.set({ sky: skyViewLutUniform(sky), volume: value() });
      frame.computePass({ label: `${PREFIX}-pass` }, (pass) => {
        pass.dispatch(kernel, Math.ceil(size[0] / 8), Math.ceil(size[1] / 8), 1);
      });
    },
    set(values) {
      live('set');
      state = resolveState(values.camera ?? cameraOf(state), values.maxDistance ?? state.maxDistance);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      kernel.dispose();
      for (const t of textures) t.destroy();
    },
    inscatter: textures[0]!,
    transmittance: textures[1]!,
    sampler: samp,
    size,
  };
  readers.set(instance, () => {
    live('aerialPerspectiveVolumeUniform');
    return value();
  });
  return instance;
}

/** The camera a state was made from (unit vectors, so `resolveState` gives the same state back). */
function cameraOf(state: State): AerialPerspectiveVolumeCamera {
  return { forward: state.forward, up: state.up, verticalFov: 2 * Math.atan(state.tanHalfFov), aspect: state.aspect };
}

/** The value for a uniform of type `AerialPerspectiveVolume` at the volume's current camera, a new object. */
export function aerialPerspectiveVolumeUniform(volume: AerialPerspectiveVolume): AerialPerspectiveVolumeValue {
  const read = readers.get(volume);
  if (!read) throw new TypeError(`${PREFIX}Uniform: not a volume made by createAerialPerspectiveVolume.`);
  return read();
}

/** The uniform value for a camera without a GPU (for tests and CPU work). Validates like `set`. */
export function aerialPerspectiveVolumeValue(
  camera: AerialPerspectiveVolumeCamera,
  maxDistance: number = AERIAL_PERSPECTIVE_VOLUME_DEFAULTS.maxDistance,
  size: readonly [number, number, number] = AERIAL_PERSPECTIVE_VOLUME_DEFAULTS.size,
): AerialPerspectiveVolumeValue {
  const s = resolveState(camera, maxDistance);
  const checked = checkSize(size);
  return { forward: s.forward, tanHalfFov: s.tanHalfFov, right: s.right, aspect: s.aspect, up: s.up, maxDistance: s.maxDistance, size: checked, _pad0: 0 };
}
