/**
 * CPU reference of `jacobian-foam`, written from `contract.md` sections 2 and 5 only (float64; the
 * WGSL of this item was not read to write it). The GPU tests compare the shader with it.
 *
 * A displacement field is read back as texel values (`Field`): `data[(j * width + i) * stride + c]`,
 * channel 0 = r (displacement along world x), 2 = b (along world z). The texture is square.
 * `scale = [sx, sy, sz]` multiplies the texel values to metres: `D = (sx * r, sz * b)`.
 */

export type Scale = readonly [number, number, number];
export type Vec2 = readonly [number, number];

export interface Field {
  readonly data: ArrayLike<number>;
  /** Side of the square texture in texels. */
  readonly width: number;
  /** Values per texel in `data` (4 for rgba16float). */
  readonly stride: number;
}

export interface FoamParameters {
  readonly patchSize: number;
  readonly scale: Scale;
  readonly threshold: number;
  readonly softness: number;
  readonly lifetime: number;
}

export const DEFAULT_SOFTNESS = 0.325;
export const DEFAULT_LIFETIME = 4;

const wrap = (i: number, n: number): number => ((i % n) + n) % n;
const saturate = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * One channel of the field sampled at `uv` (level 0, linear filter, repeat in both directions, texel
 * centres at (m + 0.5) / width).
 */
export function sampleChannel(field: Field, u: number, v: number, channel: number): number {
  const n = field.width;
  const fx = u * n - 0.5;
  const fy = v * n - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (i: number, j: number): number => field.data[(wrap(j, n) * n + wrap(i, n)) * field.stride + channel]!;
  return (
    at(x0, y0) * (1 - tx) * (1 - ty) +
    at(x0 + 1, y0) * tx * (1 - ty) +
    at(x0, y0 + 1) * (1 - tx) * ty +
    at(x0 + 1, y0 + 1) * tx * ty
  );
}

/** `D(p)`: the scaled horizontal displacement `[Dx, Dz]` in metres at rest position `p = [x, z]`. */
export function displacementAt(field: Field, scale: Scale, patchSize: number, p: Vec2): [number, number] {
  const u = p[0] / patchSize;
  const v = p[1] / patchSize;
  return [scale[0] * sampleChannel(field, u, v, 0), scale[2] * sampleChannel(field, u, v, 2)];
}

/** Jacobian of `p -> p + D(p)` by central differences `d = patchSize / width` metres apart (section 2). */
export function jacobianAt(field: Field, scale: Scale, patchSize: number, p: Vec2): number {
  const d = patchSize / field.width;
  const east = displacementAt(field, scale, patchSize, [p[0] + d, p[1]]);
  const west = displacementAt(field, scale, patchSize, [p[0] - d, p[1]]);
  const south = displacementAt(field, scale, patchSize, [p[0], p[1] + d]);
  const north = displacementAt(field, scale, patchSize, [p[0], p[1] - d]);
  const dDxdx = (east[0] - west[0]) / (2 * d);
  const dDzdx = (east[1] - west[1]) / (2 * d);
  const dDxdz = (south[0] - north[0]) / (2 * d);
  const dDzdz = (south[1] - north[1]) / (2 * d);
  return (1 + dDxdx) * (1 + dDzdz) - dDxdz * dDzdx;
}

/** `c = saturate((threshold - J) / softness)`. */
export function coverageOf(jacobian: number, threshold: number, softness: number): number {
  return saturate((threshold - jacobian) / softness);
}

/** `foam(t + dt) = max(c, foam(t) * exp(-dt / lifetime))`. */
export function fadeOf(previous: number, coverage: number, deltaSeconds: number, lifetime: number): number {
  return Math.max(coverage, previous * Math.exp(-deltaSeconds / lifetime));
}

/** The two parts of a foam value (section 2): `r` a multiple of 1/1024, `g = f - r`. Exact arithmetic. */
export function packOf(foam: number): [number, number] {
  const r = Math.floor(foam * 1024 + 0.5) / 1024;
  return [r, foam - r];
}

export const unpackOf = (r: number, g: number): number => r + g;

/**
 * Rounds to the nearest IEEE binary16 (ties to even; subnormals kept). What a half-float texel
 * holds for `value`; `Infinity` beyond the half range.
 */
export function roundToHalf(value: number): number {
  if (value === 0 || !Number.isFinite(value)) return value;
  const magnitude = Math.abs(value);
  if (magnitude >= 65520) return Math.sign(value) * Infinity;
  const exponent = Math.max(-14, Math.floor(Math.log2(magnitude)));
  const unit = 2 ** (exponent - 10);
  const scaled = magnitude / unit;
  const floor = Math.floor(scaled);
  const remainder = scaled - floor;
  const rounded = remainder > 0.5 || (remainder === 0.5 && floor % 2 === 1) ? floor + 1 : floor;
  return Math.sign(value) * rounded * unit;
}

/** The foam a `rg16float` texel holds after storing `foam`: `r` is exact, `g` goes through a half float. */
export function storedFoam(foam: number): number {
  const [r, g] = packOf(foam);
  return r + roundToHalf(g);
}

/** Centre of foam texel `(i, j)` of a `size x size` map: `p = (i + 0.5, j + 0.5) * patchSize / size`. */
export const foamTexelPosition = (i: number, j: number, size: number, patchSize: number): [number, number] => [
  ((i + 0.5) * patchSize) / size,
  ((j + 0.5) * patchSize) / size,
];

/** Jacobian at every texel of a `size x size` foam map, row-major `[j * size + i]`. */
export function jacobianMap(field: Field, parameters: Pick<FoamParameters, 'patchSize' | 'scale'>, size: number): Float64Array {
  const out = new Float64Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      out[j * size + i] = jacobianAt(field, parameters.scale, parameters.patchSize, foamTexelPosition(i, j, size, parameters.patchSize));
    }
  }
  return out;
}

/** Coverage `c` of the instant at every texel of the map. */
export function coverageMap(field: Field, parameters: FoamParameters, size: number): Float64Array {
  const jacobian = jacobianMap(field, parameters, size);
  return jacobian.map((value) => coverageOf(value, parameters.threshold, parameters.softness));
}

/** Mean of an array. */
export function mean(values: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i]!;
  return sum / values.length;
}

/**
 * One `encode`: `max(c, previous * exp(-dt / lifetime))` at every texel. `previous` is `null` for a
 * map of zeros (before the first encode, or after `reset()`). Foam values are not quantised here.
 */
export function accumulateStep(
  previous: Float64Array | null,
  field: Field,
  parameters: FoamParameters,
  size: number,
  deltaSeconds: number,
): Float64Array {
  const coverage = coverageMap(field, parameters, size);
  const out = new Float64Array(size * size);
  for (let index = 0; index < out.length; index++) {
    out[index] = fadeOf(previous ? previous[index]! : 0, coverage[index]!, deltaSeconds, parameters.lifetime);
  }
  return out;
}

// --- Fields for the tests (unscaled texel values, as a displacement texture holds them) ---

export interface SineOptions {
  /** Side of the texture in texels. */
  readonly width: number;
  readonly patchSize: number;
  /** Whole waves across the patch. */
  readonly waves: number;
  /** Peak of `dD/dx` of the intended horizontal displacement (0.8 gives `J = 1 + 0.8 cos(k x)`). */
  readonly slope: number;
  /** The `scale` component that will multiply the channel: the texel holds `A / scaleComponent`. */
  readonly scaleComponent: number;
  /** Phase added to `k * position`, radians. */
  readonly phase?: number;
  /** `x`: displacement along x, stored in `r`, varying with x. `z`: along z, in `b`, varying with z. */
  readonly axis?: 'x' | 'z';
}

/**
 * The field of the contract's worked values: `D = A sin(k x + phase)` with `k = 2 pi waves / patchSize`
 * and `A = slope / k`, stored as `A / scaleComponent` in `r` (or the same along z in `b`). rgba values
 * of float64, `a = 1`.
 */
export function sineField(options: SineOptions): Field {
  const { width, patchSize, waves, slope, scaleComponent } = options;
  const phase = options.phase ?? 0;
  const axis = options.axis ?? 'x';
  const k = (2 * Math.PI * waves) / patchSize;
  const amplitude = slope / k;
  const data = new Float64Array(width * width * 4);
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const position = (((axis === 'x' ? i : j) + 0.5) * patchSize) / width;
      const value = (amplitude / scaleComponent) * Math.sin(k * position + phase);
      const index = (j * width + i) * 4;
      data[index + (axis === 'x' ? 0 : 2)] = value;
      data[index + 3] = 1;
    }
  }
  return { data, width, stride: 4 };
}

/**
 * Two crossed sines, so `dDx/dz` and `dDz/dx` are not zero: `r` and `b` both vary with x and z.
 * `D.x = sx * r` and `D.z = sz * b` for the `scale` the test passes; the texel values are the same for
 * any scale, so the folds depend on it. Values are for `scale [-14, 34, -9]`. `gain` multiplies every
 * texel: 1 folds hard (J from about -0.1 to 3.6); the tests of filtered positions use a gentler 0.7.
 */
export function crossedSineField(width: number, gain = 1): Field {
  const data = new Float64Array(width * width * 4);
  const tau = 2 * Math.PI;
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const v = (j + 0.5) / width;
      const index = (j * width + i) * 4;
      data[index] = gain * (0.8 * Math.sin(tau * (3 * u + 2 * v)) + 0.3 * Math.cos(tau * (u - 5 * v) + 0.3));
      data[index + 1] = gain * 0.3 * Math.sin(tau * (2 * u - v));
      data[index + 2] = gain * (0.9 * Math.cos(tau * (-u + 4 * v) + 0.7) + 0.4 * Math.sin(tau * (4 * u + v)));
      data[index + 3] = 1;
    }
  }
  return { data, width, stride: 4 };
}

/** A field of zeros: `J = 1` everywhere, so no coverage. */
export const flatField = (width: number): Field => ({ data: new Float64Array(width * width * 4), width, stride: 4 });

/** The same field with every texel value rounded to a half float, as the GPU texture holds it. */
export function roundFieldToHalf(field: Field): Field {
  const data = new Float64Array(field.data.length);
  for (let i = 0; i < data.length; i++) data[i] = roundToHalf(field.data[i]!);
  return { data, width: field.width, stride: field.stride };
}
