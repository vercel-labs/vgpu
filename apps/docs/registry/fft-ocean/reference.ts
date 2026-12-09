/**
 * CPU reference of the FFT ocean, float64, shared by the GPU tests. Written from `meta.ts`
 * `derivation.equations` (which holds the band, small-wave cutoff, seed, cascade and sampling equations
 * too) and from the integer hash that it names. It is not written from the WGSL: the tests are only
 * worth something while the two stay independent.
 *
 * Nothing here touches the GPU.
 */

export const N = 256;
export const GRAVITY = 9.81;
/** The patch whose sea `amplitude` means (`meta.ts` `derivation.equations`). */
export const REFERENCE_PATCH = 265;

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface ReferenceOptions {
  windDirection: readonly [number, number];
  windSpeed: number;
  amplitude: number;
  patchSize: number;
  /** `[kMin, kMax)` in rad/m; default every wave. */
  band?: readonly [number, number];
  /** `l` of `exp(-|k|^2 l^2)`, metres; default `patchSize / 2000`. */
  smallWaveCutoff?: number;
  /** Default 0. */
  seed?: number;
}

// --- The random numbers ---

/** Integer hash, 32-bit unsigned. */
export function uhash(input: number): number {
  let v = input >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  v = Math.imul(v, 0x7feb352d) >>> 0;
  v = (v ^ (v >>> 15)) >>> 0;
  v = Math.imul(v, 0x846ca68b) >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  return v;
}

/** The hash input of a cell, with `seed * 0x9e3779b9` added (wrapping) to it; seed 0 adds nothing. */
export function random(x: number, z: number, salt: number, seed = 0): number {
  return uhash(x * 1973 + z * 9277 + salt * 26699 + 1 + Math.imul(seed, 0x9e3779b9)) / 2 ** 32;
}

/** The pair of independent normal numbers of cell (x, z). */
export function gauss(x: number, z: number, seed = 0): [number, number] {
  const u1 = Math.max(random(x, z, 0, seed), 1e-6);
  const u2 = random(x, z, 1, seed);
  const r = Math.sqrt(-2 * Math.log(u1));
  return [r * Math.cos(2 * Math.PI * u2), r * Math.sin(2 * Math.PI * u2)];
}

// --- The spectrum ---

/** The unit vector `sim.windDir` as the wiring sends it: the negated, normalized `windDirection`. */
export function spectrumWind(windDirection: readonly [number, number]): Vec2 {
  const length = Math.hypot(windDirection[0], windDirection[1]);
  return [-windDirection[0] / length, -windDirection[1] / length];
}

/** The `l` of the small-wave factor. */
export function cutoffOf(options: Pick<ReferenceOptions, 'patchSize' | 'smallWaveCutoff'>): number {
  return options.smallWaveCutoff ?? options.patchSize / 2000;
}

/** P(k) without the band: the formula of `meta.ts`, with the options' amplitude and cutoff. */
export function phillipsUnbanded(kx: number, kz: number, options: ReferenceOptions): number {
  const k2 = kx * kx + kz * kz;
  const k = Math.sqrt(k2);
  if (k < 1e-4) return 0;
  const windDir = spectrumWind(options.windDirection);
  const c = (kx / k) * windDir[0] + (kz / k) * windDir[1];
  const L = (options.windSpeed * options.windSpeed) / GRAVITY;
  const s = cutoffOf(options);
  const value = ((options.amplitude * Math.exp(-1 / (k2 * L * L))) / (k2 * k2)) * c * c * Math.exp(-k2 * s * s);
  return c < 0 ? value * 0.07 : value;
}

/** P(k) with the band: 0 unless `kMin <= |k| < kMax`. */
export function phillips(kx: number, kz: number, options: ReferenceOptions): number {
  const [kMin, kMax] = options.band ?? [0, Infinity];
  const k = Math.hypot(kx, kz);
  if (!(k >= kMin && k < kMax)) return 0;
  return phillipsUnbanded(kx, kz, options);
}

/** The wave vector of cell (x, z). */
export function waveVector(x: number, z: number, patchSize: number): Vec2 {
  return [(2 * Math.PI * (x - N / 2)) / patchSize, (2 * Math.PI * (z - N / 2)) / patchSize];
}

export interface ReferenceSpectrum {
  /** Real and imaginary parts of specX, specY, specZ at `time`, one array of N * N per channel, row z, column x. */
  re: [Float64Array, Float64Array, Float64Array];
  im: [Float64Array, Float64Array, Float64Array];
}

/** h(k, t) and the specX, specY, specZ of `meta.ts`, for every cell. */
export function referenceSpectrum(options: ReferenceOptions, time: number): ReferenceSpectrum {
  const seed = options.seed ?? 0;
  const re: ReferenceSpectrum['re'] = [new Float64Array(N * N), new Float64Array(N * N), new Float64Array(N * N)];
  const im: ReferenceSpectrum['im'] = [new Float64Array(N * N), new Float64Array(N * N), new Float64Array(N * N)];
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const [kx, kz] = waveVector(x, z, options.patchSize);
      const k = Math.hypot(kx, kz);
      // h0(k) and h0m(k) = conj(h0(-k)) with the Gaussian of the mirrored cell.
      const g = gauss(x, z, seed);
      const amplitude = Math.sqrt(phillips(kx, kz, options) / 2);
      const h0 = [amplitude * g[0], amplitude * g[1]] as const;
      const gm = gauss((N - x) % N, (N - z) % N, seed);
      const amplitudeMirrored = Math.sqrt(phillips(-kx, -kz, options) / 2);
      const h0m = [amplitudeMirrored * gm[0], -amplitudeMirrored * gm[1]] as const;
      const phase = Math.sqrt(GRAVITY * k) * time;
      const c = Math.cos(phase);
      const s = Math.sin(phase);
      // h = h0 e^(i w t) + h0m e^(-i w t)
      const hRe = h0[0] * c - h0[1] * s + (h0m[0] * c + h0m[1] * s);
      const hIm = h0[0] * s + h0[1] * c + (h0m[1] * c - h0m[0] * s);
      const index = z * N + x;
      re[1][index] = hRe;
      im[1][index] = hIm;
      if (k > 1e-6) {
        // -i h kx / |k|: (a + bi)(-i) = b - ai
        re[0][index] = (hIm * kx) / k;
        im[0][index] = (-hRe * kx) / k;
        re[2][index] = (hIm * kz) / k;
        im[2][index] = (-hRe * kz) / k;
      }
    }
  }
  return { re, im };
}

/**
 * The field at `time`: N * N * 3 values (X, Y, Z), unscaled and unrounded. The inverse transform is
 * a separable direct sum, f(x, z) = 1 / N^2 * sum_b ( sum_a spec(a, b) e^(+2 pi i a x / N) ) e^(+2 pi i b z / N),
 * evaluated from a table of the N-th roots of unity. Rows and columns of the spectrum that are all
 * zero (a narrow band leaves most of them) are skipped; that changes no value.
 */
export function referenceField(options: ReferenceOptions, time: number): Float64Array {
  const { re, im } = referenceSpectrum(options, time);
  const cosTable = new Float64Array(N);
  const sinTable = new Float64Array(N);
  for (let m = 0; m < N; m++) {
    cosTable[m] = Math.cos((2 * Math.PI * m) / N);
    sinTable[m] = Math.sin((2 * Math.PI * m) / N);
  }
  const out = new Float64Array(N * N * 3);
  for (let channel = 0; channel < 3; channel++) {
    const specRe = re[channel]!;
    const specIm = im[channel]!;
    // Sum over a (the x index of the spectrum) for every row b and output x.
    const rowRe = new Float64Array(N * N);
    const rowIm = new Float64Array(N * N);
    const busyRows: number[] = [];
    for (let b = 0; b < N; b++) {
      const nonZero: number[] = [];
      for (let a = 0; a < N; a++) if (specRe[b * N + a] !== 0 || specIm[b * N + a] !== 0) nonZero.push(a);
      if (nonZero.length === 0) continue;
      busyRows.push(b);
      for (let x = 0; x < N; x++) {
        let sumRe = 0;
        let sumIm = 0;
        for (const a of nonZero) {
          const m = (a * x) & (N - 1);
          const sr = specRe[b * N + a]!;
          const si = specIm[b * N + a]!;
          sumRe += sr * cosTable[m]! - si * sinTable[m]!;
          sumIm += sr * sinTable[m]! + si * cosTable[m]!;
        }
        rowRe[b * N + x] = sumRe;
        rowIm[b * N + x] = sumIm;
      }
    }
    // Sum over b for every column x and output z; only the real part is stored.
    for (let x = 0; x < N; x++) {
      for (let z = 0; z < N; z++) {
        let sum = 0;
        for (const b of busyRows) {
          const m = (b * z) & (N - 1);
          sum += rowRe[b * N + x]! * cosTable[m]! - rowIm[b * N + x]! * sinTable[m]!;
        }
        const sign = (x + z) % 2 === 0 ? 1 : -1;
        out[(z * N + x) * 3 + channel] = (sign * sum) / (N * N);
      }
    }
  }
  return out;
}

const referenceCache = new Map<string, Float64Array>();
/** `referenceField`, remembered for the same options and time. */
export function reference(options: ReferenceOptions, time: number): Float64Array {
  const key = JSON.stringify([options, time, options.band?.map((value) => (Number.isFinite(value) ? value : String(value)))]);
  let cached = referenceCache.get(key);
  if (!cached) {
    cached = referenceField(options, time);
    referenceCache.set(key, cached);
  }
  return cached;
}

/**
 * The spectrum recovered from a stored field: the forward transform of `(-1)^(x+z) * Y`, which is
 * `h(k, t)` for a Hermitian spectrum (cell (a, b) is the wave vector `waveVector(a, b)`).
 * `field` holds N * N texels of `stride` floats; `channel` picks X, Y or Z.
 */
export function forwardSpectrum(field: ArrayLike<number>, stride: number, channel: number): { re: Float64Array; im: Float64Array } {
  const cosTable = new Float64Array(N);
  const sinTable = new Float64Array(N);
  for (let m = 0; m < N; m++) {
    cosTable[m] = Math.cos((2 * Math.PI * m) / N);
    sinTable[m] = Math.sin((2 * Math.PI * m) / N);
  }
  // Along x, for every row z: sum_x f(x, z) e^(-2 pi i a x / N).
  const rowRe = new Float64Array(N * N);
  const rowIm = new Float64Array(N * N);
  for (let z = 0; z < N; z++) {
    for (let a = 0; a < N; a++) {
      let sumRe = 0;
      let sumIm = 0;
      for (let x = 0; x < N; x++) {
        const sign = (x + z) % 2 === 0 ? 1 : -1;
        const value = sign * field[(z * N + x) * stride + channel]!;
        const m = (a * x) & (N - 1);
        sumRe += value * cosTable[m]!;
        sumIm -= value * sinTable[m]!;
      }
      rowRe[z * N + a] = sumRe;
      rowIm[z * N + a] = sumIm;
    }
  }
  // Along z: sum_z row(a, z) e^(-2 pi i b z / N).
  const re = new Float64Array(N * N);
  const im = new Float64Array(N * N);
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      let sumRe = 0;
      let sumIm = 0;
      for (let z = 0; z < N; z++) {
        const m = (b * z) & (N - 1);
        const r = rowRe[z * N + a]!;
        const i = rowIm[z * N + a]!;
        sumRe += r * cosTable[m]! + i * sinTable[m]!;
        sumIm += i * cosTable[m]! - r * sinTable[m]!;
      }
      re[b * N + a] = sumRe;
      im[b * N + a] = sumIm;
    }
  }
  return { re, im };
}

/**
 * Mean of Y^2 over the field that parseval gives: `1 / N^4` times the sum over the cells of `|h(k, t)|^2`
 * of the reference spectrum.
 */
export function referenceMeanSquareHeight(options: ReferenceOptions, time: number): number {
  const { re, im } = referenceSpectrum(options, time);
  let sum = 0;
  for (let cell = 0; cell < N * N; cell++) sum += re[1][cell]! ** 2 + im[1][cell]! ** 2;
  return sum / N ** 4;
}

/**
 * The smallest relative distance, over the cells of a patch, between `|k|` and `edge`: the band test of
 * the GPU (f32) and of this reference (f64) agree on every cell when this is above 3e-5 (the tests' `EDGE_MARGIN`; the f32 error of `|k|` is a few parts in 10^7).
 */
export function edgeMargin(patchSize: number, edge: number): number {
  let best = Infinity;
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const [kx, kz] = waveVector(x, z, patchSize);
      best = Math.min(best, Math.abs(Math.hypot(kx, kz) - edge) / edge);
    }
  }
  return best;
}

// --- The cascades (`meta.ts` `derivation.equations`) ---

export interface CascadeInput {
  patchSizes: readonly [number, number, number];
  windDirection: readonly [number, number];
  windSpeed: number;
  amplitude: number;
  /** Default `patchSizes[2] / 400`. */
  smallWaveCutoff?: number;
}

/** The options of the three `createFftOcean` that make up the cascades. */
export function cascadePlan(input: CascadeInput): [ReferenceOptions, ReferenceOptions, ReferenceOptions] {
  const { patchSizes } = input;
  const cutoff = input.smallWaveCutoff ?? patchSizes[2] / 400;
  const edges = [0, (13 * Math.PI) / patchSizes[1], (13 * Math.PI) / patchSizes[2], Infinity];
  return [0, 1, 2].map((i) => ({
    windDirection: input.windDirection,
    windSpeed: input.windSpeed,
    amplitude: input.amplitude * (REFERENCE_PATCH / patchSizes[i]!) ** 2,
    patchSize: patchSizes[i]!,
    band: [edges[i]!, edges[i + 1]!] as [number, number],
    smallWaveCutoff: cutoff,
    seed: i,
  })) as unknown as [ReferenceOptions, ReferenceOptions, ReferenceOptions];
}

/**
 * The energy per unit area of wave numbers of a field along the wind (`meta.ts` `derivation.equations`):
 * `amplitude * P_1(k) * (patchSize / (2 pi))^2`, with `P_1` the formula for amplitude 1, `k` the wave
 * number, taken along the wave vector that points with the spectrum's wind (`k^ . w^ = 1`).
 */
export function energyDensity(options: ReferenceOptions, k: number): number {
  const wind = spectrumWind(options.windDirection);
  const one = { ...options, amplitude: 1 };
  return options.amplitude * phillipsUnbanded(k * wind[0], k * wind[1], one) * (options.patchSize / (2 * Math.PI)) ** 2;
}

// --- Sampling the fields (`meta.ts` `derivation.equations`) ---

/** Bilinear sample of a read-back field with repeat addressing; `x`, `z` in texels, texel centres at i + 0.5. */
export function bilinear(field: ArrayLike<number>, stride: number, x: number, z: number): Vec3 {
  const fx = x - 0.5;
  const fz = z - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const wrap = (i: number) => ((i % N) + N) % N;
  const out: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const at = (i: number, j: number) => field[(wrap(j) * N + wrap(i)) * stride + c]!;
    out[c] =
      at(x0, z0) * (1 - tx) * (1 - tz) +
      at(x0 + 1, z0) * tx * (1 - tz) +
      at(x0, z0 + 1) * (1 - tx) * tz +
      at(x0 + 1, z0 + 1) * tx * tz;
  }
  return out;
}

/** What the WGSL `FftOceanCascades` struct holds. */
export interface SeaValues {
  patchSizes: readonly [number, number, number];
  heightScale: number;
  weights: readonly [number, number, number];
  choppyScale: number;
}

/** Scaled displacement `(-X * choppy, Y * height, -Z * choppy)` of field `i` at the rest position `p` (metres), unweighted. */
export function scaledDisplacement(fields: readonly ArrayLike<number>[], sea: SeaValues, i: number, p: Vec2): Vec3 {
  const patch = sea.patchSizes[i]!;
  const [X, Y, Z] = bilinear(fields[i]!, 4, (p[0] / patch) * N, (p[1] / patch) * N);
  return [-X * sea.choppyScale, Y * sea.heightScale, -Z * sea.choppyScale];
}

/** `sum_i sea.weights[i] * scaled displacement of field i at p`. */
export function cascadesDisplacement(fields: readonly ArrayLike<number>[], sea: SeaValues, p: Vec2): Vec3 {
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const d = scaledDisplacement(fields, sea, i, p);
    for (let c = 0; c < 3; c++) out[c] += sea.weights[i]! * d[c]!;
  }
  return out;
}

export interface CascadesSampleValue {
  position: Vec3;
  normal: Vec3;
  /** The Jacobian of the horizontal map. */
  foam: number;
}

/**
 * Position, normal and Jacobian at the rest position `p`, with the weights `weights` (not `sea.weights`):
 * each cascade's forward differences use its own step `patchSizes[i] / 256`, and the derivatives add.
 */
export function cascadesSample(fields: readonly ArrayLike<number>[], sea: SeaValues, weights: readonly [number, number, number], p: Vec2): CascadesSampleValue {
  const position: Vec3 = [p[0], 0, p[1]];
  const tangentX: Vec3 = [1, 0, 0];
  const tangentZ: Vec3 = [0, 0, 1];
  for (let i = 0; i < 3; i++) {
    const d = sea.patchSizes[i]! / N;
    const centre = scaledDisplacement(fields, sea, i, p);
    const east = scaledDisplacement(fields, sea, i, [p[0] + d, p[1]]);
    const south = scaledDisplacement(fields, sea, i, [p[0], p[1] + d]);
    for (let c = 0; c < 3; c++) {
      position[c] += weights[i]! * centre[c]!;
      tangentX[c] += (weights[i]! * (east[c]! - centre[c]!)) / d;
      tangentZ[c] += (weights[i]! * (south[c]! - centre[c]!)) / d;
    }
  }
  // normal = tangentZ x tangentX, pointing up
  let n: Vec3 = [
    tangentZ[1] * tangentX[2] - tangentZ[2] * tangentX[1],
    tangentZ[2] * tangentX[0] - tangentZ[0] * tangentX[2],
    tangentZ[0] * tangentX[1] - tangentZ[1] * tangentX[0],
  ];
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const length = Math.hypot(...n);
  return {
    position,
    normal: [n[0] / length, n[1] / length, n[2] / length],
    foam: tangentX[0] * tangentZ[2] - tangentX[2] * tangentZ[0],
  };
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Per cascade `1 - smoothstep(start, end, footprint / (patchSizes[i] / 256))`. */
export function cascadesFadeRange(patchSizes: readonly [number, number, number], footprint: number, start: number, end: number): Vec3 {
  return patchSizes.map((patch) => 1 - smoothstep(start, end, footprint / (patch / N))) as Vec3;
}

/** `cascadesFadeRange` from 4 to 32 texels, the range of `fftOceanCascadesFade`. */
export function cascadesFade(patchSizes: readonly [number, number, number], footprint: number): Vec3 {
  return cascadesFadeRange(patchSizes, footprint, 4, 32);
}
