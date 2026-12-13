/**
 * Diffuse light from an environment in nine numbers per colour (Ramamoorthi, Hanrahan, "An Efficient
 * Representation for Irradiance Environment Maps", SIGGRAPH 2001): the projection pass of an
 * equirectangular environment, the uniform builders, and the CPU twins of `sh-irradiance.wgsl`.
 *
 * The CPU twins are written from the contract, not from the shader: the basis from the closed forms
 * (sqrt(1 / (4 pi)), sqrt(3 / (4 pi)), ...), the irradiance as sum A_l L_lm Y_lm(n) (the shader uses the
 * expanded equation 13 of the paper), the projection with the exact solid angle of each texel. Doubles.
 *
 * Conventions: unit directions in the caller's frame; L_lm = integral of L(w) Y_lm(w) dw; index
 * l (l + 1) + m; equirectangular textures are y up, u = 0.5 along -z, v = 0 straight up (see
 * `shEquirectDirectionCpu`).
 *
 * `createShProjection(gpu)` adds one compute pass per `encode(frame, environment)` (one workgroup of
 * 128 threads reading every texel once) and writes the nine coefficients to `coefficients`, a 144-byte
 * storage buffer laid out as the WGSL struct `ShL2`. It never submits, presents or reads the clock.
 */
import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer, type Target, type Texture } from 'vgpu';

import projectShader from './passes/sh-project.wgsl';

export type Vec3 = [number, number, number];

/** Nine coefficients, rgb each, in index order l (l + 1) + m. */
export type ShCoefficients = Vec3[];

/** The value of a uniform or storage struct `ShL2`: nine vec4 with rgb in xyz and w = 0. */
export interface ShL2Value {
  coefficients: [number, number, number, number][];
}

/** Bytes of one `ShL2`: nine vec4f. */
export const SH_L2_BYTES = 144;

/** The convolution of a clamped cosine with each band: A_0 = pi, A_1 = 2 pi / 3, A_2 = pi / 4. */
export const SH_COSINE_BANDS = [Math.PI, (2 * Math.PI) / 3, Math.PI / 4] as const;

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function vector(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    fail(fn, `${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

function coefficientsOf(fn: string, value: unknown): ShCoefficients {
  if (!Array.isArray(value) || value.length !== 9) fail(fn, `coefficients must be nine [r, g, b] entries, got ${JSON.stringify(value)}.`);
  return value.map((entry, i) => vector(fn, `coefficients[${i}]`, entry));
}

/** The nine basis values Y_lm(direction) from their closed forms; `direction` must be unit. */
export function shBasis9Cpu(direction: Vec3): number[] {
  const [x, y, z] = vector('shBasis9Cpu', 'direction', direction);
  const k0 = Math.sqrt(1 / (4 * Math.PI));
  const k1 = Math.sqrt(3 / (4 * Math.PI));
  const k2 = Math.sqrt(15 / (4 * Math.PI));
  const k20 = Math.sqrt(5 / (16 * Math.PI));
  const k22 = Math.sqrt(15 / (16 * Math.PI));
  return [k0, k1 * y, k1 * z, k1 * x, k2 * x * y, k2 * y * z, k20 * (3 * z * z - 1), k2 * x * z, k22 * (x * x - y * y)];
}

/** The irradiance sum over l of A_l L_lm Y_lm(normal); `normal` must be unit. */
export function shIrradianceCpu(coefficients: ShCoefficients, normal: Vec3): Vec3 {
  const c = coefficientsOf('shIrradianceCpu', coefficients);
  const y = shBasis9Cpu(vector('shIrradianceCpu', 'normal', normal));
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 9; i++) {
    const band = i === 0 ? 0 : i < 4 ? 1 : 2;
    for (let k = 0; k < 3; k++) out[k] += SH_COSINE_BANDS[band] * c[i]![k]! * y[i]!;
  }
  return out;
}

/** The band-limited radiance sum L_lm Y_lm(direction). */
export function shRadianceCpu(coefficients: ShCoefficients, direction: Vec3): Vec3 {
  const c = coefficientsOf('shRadianceCpu', coefficients);
  const y = shBasis9Cpu(vector('shRadianceCpu', 'direction', direction));
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) out[k] += c[i]![k]! * y[i]!;
  return out;
}

/** The direction of an equirectangular coordinate: theta = pi v, phi = 2 pi (u - 0.5), (sin theta sin phi, cos theta, -sin theta cos phi). */
export function shEquirectDirectionCpu(u: number, v: number): Vec3 {
  if (!Number.isFinite(u) || !Number.isFinite(v)) fail('shEquirectDirectionCpu', `u and v must be finite numbers, got ${u}, ${v}.`);
  const theta = Math.PI * v;
  const phi = 2 * Math.PI * (u - 0.5);
  return [Math.sin(theta) * Math.sin(phi), Math.cos(theta), -Math.sin(theta) * Math.cos(phi)];
}

/** The equirectangular coordinate of a unit direction, u in [0, 1], v in [0, 1]; u = 0.5 at the poles. */
export function shEquirectUvCpu(direction: Vec3): [number, number] {
  const [x, y, z] = vector('shEquirectUvCpu', 'direction', direction);
  return [x === 0 && z === 0 ? 0.5 : Math.atan2(x, -z) / (2 * Math.PI) + 0.5, Math.acos(Math.min(Math.max(y, -1), 1)) / Math.PI];
}

/**
 * Projects an equirectangular environment onto the nine coefficients: the sum over texels of
 * radiance x solid angle x Y_lm(texel centre), with the exact solid angle of each texel,
 * (2 pi / width) (cos theta0 - cos theta1). `pixels` holds `channels` floats per texel, rows from the
 * top (v = 0) down; rgb are the first three.
 */
export function shProjectCpu(pixels: ArrayLike<number>, width: number, height: number, channels = 4): ShCoefficients {
  const fn = 'shProjectCpu';
  if (!Number.isInteger(width) || width < 1) fail(fn, `width must be a positive integer, got ${String(width)}.`);
  if (!Number.isInteger(height) || height < 1) fail(fn, `height must be a positive integer, got ${String(height)}.`);
  if (!Number.isInteger(channels) || channels < 3) fail(fn, `channels must be an integer of 3 or more, got ${String(channels)}.`);
  if (!pixels || pixels.length !== width * height * channels) {
    fail(fn, `pixels must hold width * height * channels = ${width * height * channels} numbers, got ${pixels?.length}.`);
  }
  const out: ShCoefficients = Array.from({ length: 9 }, (): Vec3 => [0, 0, 0]);
  for (let row = 0; row < height; row++) {
    const solidAngle = ((2 * Math.PI) / width) * (Math.cos((Math.PI * row) / height) - Math.cos((Math.PI * (row + 1)) / height));
    for (let column = 0; column < width; column++) {
      const y = shBasis9Cpu(shEquirectDirectionCpu((column + 0.5) / width, (row + 0.5) / height));
      const base = (row * width + column) * channels;
      for (let i = 0; i < 9; i++) {
        for (let k = 0; k < 3; k++) out[i]![k] += pixels[base + k]! * solidAngle * y[i]!;
      }
    }
  }
  return out;
}

/** The value of a uniform `ShL2` from nine rgb coefficients. Throws, naming the entry, on a bad one. */
export function shL2Uniform(coefficients: ShCoefficients): ShL2Value {
  return { coefficients: coefficientsOf('shL2Uniform', coefficients).map(([r, g, b]) => [r, g, b, 0]) };
}

/** The nine rgb coefficients of an `ShL2` read back from the GPU (36 floats, or the 144-byte buffer). */
export function shCoefficientsFromFloats(data: ArrayBuffer | Float32Array): ShCoefficients {
  const floats = data instanceof Float32Array ? data : new Float32Array(data);
  if (floats.length < 36) fail('shCoefficientsFromFloats', `data must hold 36 floats (144 bytes), got ${floats.length}.`);
  return Array.from({ length: 9 }, (_, i): Vec3 => [floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!]);
}

export interface ShProjectionOptions {
  /** Label prefix of the GPU objects. Default `'sh-irradiance'`. */
  readonly label?: string;
}

export interface ShProjection {
  /** 144 bytes, the WGSL struct `ShL2`, written by the pass of the last `encode`. Bind it as `var<storage, read>`. */
  readonly coefficients: StorageBuffer;
  /**
   * Adds the projection pass of `environment` (an equirectangular `Target` or sampled `Texture`, mip 0,
   * any size, rgb radiance) to `frame`. Call it when the environment changes, not every frame.
   */
  encode(frame: Frame, environment: Target | Texture): void;
  /** Reads `coefficients` back (for tests, or to keep them on the CPU). Call after the frame is submitted. */
  read(): Promise<ShCoefficients>;
  /** Releases the pass and the buffer. Calling it again does nothing. */
  dispose(): void;
}

/** Compiles the projection pass. Resolves once its pipeline exists, so `encode` creates none inside a frame. */
export async function createShProjection(gpu: Gpu, options: ShProjectionOptions = {}): Promise<ShProjection> {
  if (!options || typeof options !== 'object') fail('createShProjection', `options must be an object, got ${String(options)}.`);
  if (options.label !== undefined && typeof options.label !== 'string') fail('createShProjection', `label must be a string, got ${String(options.label)}.`);
  const label = options.label ?? 'sh-irradiance';
  const coefficients = storage(gpu, SH_L2_BYTES, 'read-write');
  let kernel: Compute;
  try {
    kernel = compute(gpu, projectShader, { label: `${label}-project`, set: { result: coefficients } });
    await kernel.compile();
  } catch (error) {
    (coefficients as { destroy?: () => void }).destroy?.();
    throw error;
  }
  let disposed = false;
  let bound: Target | Texture | undefined;
  return {
    coefficients,
    encode(frame, environment) {
      if (disposed) throw new Error('shProjection.encode: called after dispose().');
      if (!environment || typeof environment !== 'object') {
        throw new TypeError(`shProjection.encode: environment must be a Target or a Texture, got ${String(environment)}.`);
      }
      if (environment !== bound) {
        kernel.set({ environment });
        bound = environment;
      }
      frame.computePass({ label: `${label}-project` }, (pass) => pass.dispatch(kernel, 1));
    },
    async read() {
      if (disposed) throw new Error('shProjection.read: called after dispose().');
      return shCoefficientsFromFloats(await coefficients.read());
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      kernel.dispose();
      (coefficients as { destroy?: () => void }).destroy?.();
    },
  };
}
