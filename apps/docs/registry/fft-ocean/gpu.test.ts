/**
 * Field tests of the FFT ocean on the native adapter: the 256 x 256 field read back from `texture`
 * is compared with a CPU reference written from `decisions.md` D2 (not from the WGSL), and
 * `fftOceanSample` is run through `sample-probe.wgsl` and compared with the same field on the CPU.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import {
  createFftOcean,
  createFftOceanReader,
  fftOceanSurfaceUniform,
  halfToFloat,
  type FftOcean,
  type FftOceanOptions,
  type FftOceanReader,
} from './fft-ocean';
import probeShader from './sample-probe.wgsl';

type NodeGpu = Awaited<ReturnType<typeof init>>;

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

let mathTests = 0;

/** Registers a test that needs the native adapter; without one it is skipped with a message that counts them. */
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout?: number): void {
  mathTests++;
  it(name, async (context) => {
    if (!gpu) {
      context.skip(
        `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} maths tests of this file (field vs CPU reference, seekable, deterministic, mean, set, direction of travel, sample, Jacobian) were skipped, not run`,
      );
    }
    await body(gpu!);
  }, timeout);
}

const N = 256;
const GRAVITY = 9.81;
const DEFAULTS = { windDirection: [Math.cos((18 * Math.PI) / 180), Math.sin((18 * Math.PI) / 180)] as [number, number], windSpeed: 24, amplitude: 4, patchSize: 265 };
type Parameters = typeof DEFAULTS;

// --- CPU reference, written from decisions.md D2 only (not from the WGSL). float64. ---

/** Integer hash of D2, 32-bit unsigned. */
function uhash(input: number): number {
  let v = input >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  v = Math.imul(v, 0x7feb352d) >>> 0;
  v = (v ^ (v >>> 15)) >>> 0;
  v = Math.imul(v, 0x846ca68b) >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  return v;
}

const random = (x: number, z: number, salt: number): number => uhash(x * 1973 + z * 9277 + salt * 26699 + 1) / 2 ** 32;

/** The pair of independent normal numbers of cell (x, z). */
function gauss(x: number, z: number): [number, number] {
  const u1 = Math.max(random(x, z, 0), 1e-6);
  const u2 = random(x, z, 1);
  const r = Math.sqrt(-2 * Math.log(u1));
  return [r * Math.cos(2 * Math.PI * u2), r * Math.sin(2 * Math.PI * u2)];
}

function phillips(kx: number, kz: number, p: Parameters): number {
  const k2 = kx * kx + kz * kz;
  const k = Math.sqrt(k2);
  if (k < 1e-4) return 0;
  // `sim.windDir` as the wiring sends it: the negated, normalized `windDirection` (waves travel with the wind).
  const length = Math.hypot(p.windDirection[0], p.windDirection[1]);
  const windDir = [-p.windDirection[0] / length, -p.windDirection[1] / length] as const;
  const c = (kx / k) * windDir[0] + (kz / k) * windDir[1];
  const L = (p.windSpeed * p.windSpeed) / GRAVITY;
  const s = p.patchSize / 2000;
  const value = (p.amplitude * Math.exp(-1 / (k2 * L * L))) / (k2 * k2) * c * c * Math.exp(-k2 * s * s);
  return c < 0 ? value * 0.07 : value;
}

/**
 * The field at `time`: N * N * 3 values (X, Y, Z), unscaled and unrounded. The inverse transform is
 * a separable direct sum, f(x, z) = 1 / N^2 * sum_b ( sum_a spec(a, b) e^(+2 pi i a x / N) ) e^(+2 pi i b z / N),
 * evaluated from a table of the N-th roots of unity.
 */
function referenceField(options: Parameters, time: number): Float64Array {
  const re = [new Float64Array(N * N), new Float64Array(N * N), new Float64Array(N * N)]; // X, Y, Z
  const im = [new Float64Array(N * N), new Float64Array(N * N), new Float64Array(N * N)];
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const kx = (2 * Math.PI * (x - N / 2)) / options.patchSize;
      const kz = (2 * Math.PI * (z - N / 2)) / options.patchSize;
      const k = Math.hypot(kx, kz);
      // h0(k) and h0m(k) = conj(h0(-k)) with the Gaussian of the mirrored cell.
      const g = gauss(x, z);
      const amplitude = Math.sqrt(phillips(kx, kz, options) / 2);
      const h0 = [amplitude * g[0], amplitude * g[1]] as const;
      const gm = gauss((N - x) % N, (N - z) % N);
      const amplitudeMirrored = Math.sqrt(phillips(-kx, -kz, options) / 2);
      const h0m = [amplitudeMirrored * gm[0], -amplitudeMirrored * gm[1]] as const;
      const phase = Math.sqrt(GRAVITY * k) * time;
      const c = Math.cos(phase);
      const s = Math.sin(phase);
      // h = h0 e^(i w t) + h0m e^(-i w t)
      const hRe = h0[0] * c - h0[1] * s + (h0m[0] * c + h0m[1] * s);
      const hIm = h0[0] * s + h0[1] * c + (h0m[1] * c - h0m[0] * s);
      const index = z * N + x;
      re[1]![index] = hRe;
      im[1]![index] = hIm;
      if (k > 1e-6) {
        // -i h kx / |k|: (a + bi)(-i) = b - ai
        re[0]![index] = (hIm * kx) / k;
        im[0]![index] = (-hRe * kx) / k;
        re[2]![index] = (hIm * kz) / k;
        im[2]![index] = (-hRe * kz) / k;
      }
    }
  }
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
    for (let b = 0; b < N; b++) {
      for (let x = 0; x < N; x++) {
        let sumRe = 0;
        let sumIm = 0;
        for (let a = 0; a < N; a++) {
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
        for (let b = 0; b < N; b++) {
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
function reference(options: Parameters, time: number): Float64Array {
  const key = JSON.stringify([options, time]);
  let cached = referenceCache.get(key);
  if (!cached) {
    cached = referenceField(options, time);
    referenceCache.set(key, cached);
  }
  return cached;
}

// --- Reading the field and comparing ---

/** Encodes `ocean` at `time` in a frame of its own and reads `texture` back as N * N * 4 floats. */
async function fieldAt(g: NodeGpu, ocean: FftOcean, time: number): Promise<Float32Array> {
  frame(g, (current) => ocean.encode(current, time));
  return ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
}

async function fresh(g: NodeGpu, options: FftOceanOptions, time: number): Promise<Float32Array> {
  const ocean = await createFftOcean(g, options);
  try {
    return await fieldAt(g, ocean, time);
  } finally {
    ocean.dispose();
  }
}

/** First index where two arrays differ, or -1. */
function firstDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return 0;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i]) && !(a[i] === b[i])) return i;
  return -1;
}

interface Comparison {
  /** Largest |gpu - reference| / tolerance bound of the element, over every X, Y, Z value. 1 or less passes. */
  worstRatio: number;
  /** Largest |gpu - reference|. */
  maxAbs: number;
  /** Largest |reference|. */
  peak: number;
  /** rms(gpu - reference) / rms(reference). */
  relativeRms: number;
  /** Largest |W|: the fourth channel must stay 0. */
  maxW: number;
}

// Tolerance of one value, from what the storage can hold and what the arithmetic costs:
//  - The field is stored as rgba16float: 10 mantissa bits, so the GPU converts each f32 result to
//    half where the reference rounds nothing. A correct conversion rounds by up to half a unit in the
//    last place, but a GPU may also truncate: this machine's Metal does, and its signed error is
//    spread evenly over one whole unit (measured on the t = 7.3 s field). One unit in the last place
//    is at most 2^-10 of the value; the tolerance is 2^-9, twice that, so a different rounding
//    mode on another GPU cannot fail it.
//  - The two f32 transforms (256 points each) and the f32 sin, cos, log, exp and sqrt of the
//    spectrum add a little error of their own. An absolute floor of 2e-5 of the peak covers values
//    near zero, where half precision is finer than that error. It is a measured margin, not a
//    derived one: the worst error over the three cases below is 0.96 of the bound, which is where
//    the one-unit truncation above puts it.
const RELATIVE_TOLERANCE = 2 ** -9;
const PEAK_FLOOR = 2e-5;
/** The same, summed over the whole field: rms error relative to the rms of the field. */
const RMS_TOLERANCE = 1e-3;

function compare(field: Float32Array, expected: Float64Array): Comparison {
  let peak = 0;
  for (const value of expected) peak = Math.max(peak, Math.abs(value));
  let worstRatio = 0;
  let maxAbs = 0;
  let maxW = 0;
  let errorSquares = 0;
  let valueSquares = 0;
  for (let cell = 0; cell < N * N; cell++) {
    for (let c = 0; c < 3; c++) {
      const want = expected[cell * 3 + c]!;
      const error = Math.abs(field[cell * 4 + c]! - want);
      const bound = RELATIVE_TOLERANCE * Math.abs(want) + PEAK_FLOOR * peak;
      worstRatio = Math.max(worstRatio, error / bound);
      maxAbs = Math.max(maxAbs, error);
      errorSquares += error * error;
      valueSquares += want * want;
    }
    maxW = Math.max(maxW, Math.abs(field[cell * 4 + 3]!));
  }
  return { worstRatio, maxAbs, peak, relativeRms: Math.sqrt(errorSquares / valueSquares), maxW };
}

describe('the field against the CPU reference', () => {
  const cases = [
    { name: 'default options, t = 0 s', options: DEFAULTS, time: 0 },
    { name: 'default options, t = 7.3 s', options: DEFAULTS, time: 7.3 },
    {
      name: 'other wind, amplitude and patch (wind [0.3, -1], 15 m/s, amplitude 2, patch 120 m), t = 3.1 s',
      options: { windDirection: [0.3, -1] as [number, number], windSpeed: 15, amplitude: 2, patchSize: 120 },
      time: 3.1,
    },
  ];
  for (const { name, options, time } of cases) {
    mathTest(name, async (g) => {
      const field = await fresh(g, options, time);
      const result = compare(field, reference(options, time));
      console.info(`fft-ocean field vs reference (${time} s): peak ${result.peak.toFixed(4)}, max abs error ${result.maxAbs.toExponential(2)}, rms relative ${result.relativeRms.toExponential(2)}, worst/tolerance ${result.worstRatio.toFixed(2)}`);
      expect(result.peak).toBeGreaterThan(0.01); // the reference is not trivially zero
      expect(result.worstRatio).toBeLessThanOrEqual(1);
      expect(result.relativeRms).toBeLessThan(RMS_TOLERANCE);
      expect(result.maxW).toBe(0);
    });
  }
});

describe('the field as a function of time and options', () => {
  mathTest('is seekable: encode(t = 5) after encode(t = 9) gives exactly the field of a fresh encode(t = 5)', async (g) => {
    const ocean = await createFftOcean(g);
    try {
      const at9 = await fieldAt(g, ocean, 9);
      const at5 = await fieldAt(g, ocean, 5);
      const freshAt5 = await fresh(g, {}, 5);
      expect(firstDifference(at9, at5), 't = 9 and t = 5 should differ').not.toBe(-1);
      expect(firstDifference(at5, freshAt5)).toBe(-1);
      // And forward again, and the same time twice.
      const again9 = await fieldAt(g, ocean, 9);
      expect(firstDifference(at9, again9)).toBe(-1);
    } finally {
      ocean.dispose();
    }
  });

  mathTest('is deterministic: two instances with the same options give identical fields', async (g) => {
    const options = { windSpeed: 18, amplitude: 3, patchSize: 200, windDirection: [1, 0.4] as [number, number] };
    const a = await createFftOcean(g, options);
    const b = await createFftOcean(g, options);
    try {
      expect(firstDifference(await fieldAt(g, a, 2.25), await fieldAt(g, b, 2.25))).toBe(-1);
    } finally {
      a.dispose();
      b.dispose();
    }
  });

  mathTest('has a mean height of zero, and a different wind gives a different field', async (g) => {
    const base = await fresh(g, {}, 4);
    const rms = (field: Float32Array, c: number) => {
      let sum = 0;
      for (let cell = 0; cell < N * N; cell++) sum += field[cell * 4 + c]! ** 2;
      return Math.sqrt(sum / (N * N));
    };
    const mean = (field: Float32Array, c: number) => {
      let sum = 0;
      for (let cell = 0; cell < N * N; cell++) sum += field[cell * 4 + c]!;
      return sum / (N * N);
    };
    // k = 0 carries no energy, so the mean of Y (and of X, Z) is 0; what is left is half-precision rounding.
    expect(rms(base, 1)).toBeGreaterThan(0.01);
    for (const c of [0, 1, 2]) expect(Math.abs(mean(base, c))).toBeLessThan(1e-3 * rms(base, c));

    const relativeDifference = (a: Float32Array, b: Float32Array) => {
      let diff = 0;
      let norm = 0;
      for (let cell = 0; cell < N * N; cell++) {
        diff += (a[cell * 4 + 1]! - b[cell * 4 + 1]!) ** 2;
        norm += a[cell * 4 + 1]! ** 2;
      }
      return Math.sqrt(diff / norm);
    };
    const slower = await fresh(g, { windSpeed: 12 }, 4);
    const turned = await fresh(g, { windDirection: [-0.2, 1] }, 4);
    const bigger = await fresh(g, { amplitude: 8 }, 4);
    const wider = await fresh(g, { patchSize: 150 }, 4);
    for (const other of [slower, turned, bigger, wider]) expect(relativeDifference(base, other)).toBeGreaterThan(0.1);
  });

  mathTest('set() rebuilds the spectrum: after set(options) the field is that of a fresh instance with them', async (g) => {
    const changed = { windSpeed: 11, amplitude: 2.5, patchSize: 180, windDirection: [-0.5, 1] as [number, number] };
    const ocean = await createFftOcean(g);
    try {
      const before = await fieldAt(g, ocean, 1.5);
      ocean.set(changed);
      expect(ocean.patchSize).toBe(180);
      const after = await fieldAt(g, ocean, 1.5);
      expect(firstDifference(before, after)).not.toBe(-1);
      expect(firstDifference(after, await fresh(g, changed, 1.5))).toBe(-1);
    } finally {
      ocean.dispose();
    }
  });

  mathTest('waves travel with the wind: for wind (1, 0) the height pattern moves towards +x between t = 2.0 s and t = 2.5 s', async (g) => {
    /** The shift of the pattern, in texels, that best aligns `before` with `after` (circular cross-correlation of the heights). */
    const travel = (before: Float32Array, after: Float32Array): [number, number] => {
      let best: [number, number] = [0, 0];
      let bestValue = -Infinity;
      for (let sz = -12; sz <= 12; sz++) {
        for (let sx = -48; sx <= 48; sx++) {
          let sum = 0;
          for (let z = 0; z < N; z++) {
            const zFrom = (z - sz + N) % N;
            for (let x = 0; x < N; x++) {
              sum += before[(zFrom * N + ((x - sx + N) % N)) * 4 + 1]! * after[(z * N + x) * 4 + 1]!;
            }
          }
          if (sum > bestValue) {
            bestValue = sum;
            best = [sx, sz];
          }
        }
      }
      return best;
    };
    const wind = { windDirection: [1, 0] as [number, number] };
    const ocean = await createFftOcean(g, wind);
    const rotated = await createFftOcean(g, { windDirection: [0, 1] });
    try {
      const [sx, sz] = travel(await fieldAt(g, ocean, 2), await fieldAt(g, ocean, 2.5));
      const [sx2, sz2] = travel(await fieldAt(g, rotated, 2), await fieldAt(g, rotated, 2.5));
      console.info(`fft-ocean travel in 0.5 s (texels): wind (1, 0) -> (${sx}, ${sz}); wind (0, 1) -> (${sx2}, ${sz2})`);
      expect(sx).toBeGreaterThan(0);
      expect(Math.abs(sx)).toBeGreaterThan(Math.abs(sz));
      expect(sz2).toBeGreaterThan(0);
      expect(Math.abs(sz2)).toBeGreaterThan(Math.abs(sx2));
    } finally {
      ocean.dispose();
      rotated.dispose();
    }
  });
});

// --- fftOceanSample through the probe shader ---

const PROBES = 32;
const MODE_POSITION = 0;
const MODE_NORMAL = 1;
const MODE_DISPLACEMENT = 2;
const MODE_FOAM = 3;
const HEIGHT_SCALE = 34;
const CHOPPY_SCALE = 14;
/**
 * Shifts of the probes in field texels. At a texel centre the filter returns the stored texel, so
 * the result is exact up to f32 arithmetic ("exact"). Halfway between texels the weights are 1/2, but
 * the GPU interpolates in reduced precision: the filtered value is off by up to one unit in the last
 * place of a half float (measured 2e-3 m on a 4.9 m height here), so these probes have a looser bound.
 * The last shift is a texel centre one whole patch away, which only passes if the sampler repeats.
 */
const SHIFTS: { shift: [number, number]; exact: boolean }[] = [
  { shift: [0.5, 0.5], exact: true },
  { shift: [0, 0], exact: false },
  { shift: [0.5, 0], exact: false },
  { shift: [256.5, -255.5], exact: true },
];

/** Position and displacement, metres, at texel centres: f32 rounding of values up to 265 is 3e-5. */
const POSITION_TOLERANCE = 1e-4;
/** Position and displacement between texels: 2^-10 of the largest scaled value, plus the exact bound. */
const FILTER_TOLERANCE = 2 ** -10;
const NORMAL_TOLERANCE = 1e-2;
const FOAM_TOLERANCE = 1e-3;
/** The Jacobian between texels differences two filtered values 1 texel apart: five times the bound. */
const FOAM_FILTER_TOLERANCE = 5e-3;

type Vec3 = [number, number, number];

/** Bilinear sample of the read-back field with repeat addressing; `x`, `z` in texels, texel centres at i + 0.5. */
function sampleField(field: Float32Array, x: number, z: number): Vec3 {
  const fx = x - 0.5;
  const fz = z - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const wrap = (i: number) => ((i % N) + N) % N;
  const out: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const at = (i: number, j: number) => field[(wrap(j) * N + wrap(i)) * 4 + c]!;
    out[c] =
      at(x0, z0) * (1 - tx) * (1 - tz) +
      at(x0 + 1, z0) * tx * (1 - tz) +
      at(x0, z0 + 1) * (1 - tx) * tz +
      at(x0 + 1, z0 + 1) * tx * tz;
  }
  return out;
}

/** The scaled displacement: the horizontal part is negated, so a positive choppy scale pulls points together on the crests. */
const scaled = (d: Vec3): Vec3 => [-d[0] * CHOPPY_SCALE, d[1] * HEIGHT_SCALE, -d[2] * CHOPPY_SCALE];

describe('fftOceanSample', () => {
  mathTest('returns rest position plus scaled displacement, a unit normal that matches finite differences, and the Jacobian', async (g) => {
    const ocean = await createFftOcean(g);
    const output = target(g, { size: [PROBES, PROBES], format: 'rgba32float' });
    const probe = effect(g, probeShader, { label: 'fft-ocean-sample-probe' });
    try {
      const field = await fieldAt(g, ocean, 6.4);
      probe.set({
        ocean: fftOceanSurfaceUniform(ocean, { height: HEIGHT_SCALE, choppy: CHOPPY_SCALE }),
        field: ocean.texture,
        fieldSampler: ocean.sampler,
      });
      const run = async (shift: [number, number], mode: number): Promise<Float32Array> => {
        probe.set({ probe: { shift, mode, _pad: 0 } });
        frame(g, (current) => current.pass(output, probe));
        return output.color.readFloats({ mipLevel: 0, region: 'all' });
      };

      const spacing = ocean.patchSize / N;
      // Worst error (as a multiple of its tolerance) of each quantity, over every probe.
      let worstPosition = 0;
      let worstDisplacement = 0;
      let worstNormal = 0;
      let worstLength = 0;
      let worstFoam = 0;
      let rawPosition = 0;
      let rawFoam = 0;
      let peakScaled = 0;
      for (let cell = 0; cell < N * N; cell++) peakScaled = Math.max(peakScaled, ...scaled([field[cell * 4]!, field[cell * 4 + 1]!, field[cell * 4 + 2]!]).map(Math.abs));
      let rangeFoam: [number, number] = [Infinity, -Infinity];
      let rangeHeight = 0;
      for (const { shift, exact } of SHIFTS) {
        const positions = await run(shift, MODE_POSITION);
        const normals = await run(shift, MODE_NORMAL);
        const displacements = await run(shift, MODE_DISPLACEMENT);
        const foams = await run(shift, MODE_FOAM);
        for (let j = 0; j < PROBES; j++) {
          for (let i = 0; i < PROBES; i++) {
            const texel = [i * 8 + 3 + shift[0], j * 8 + 3 + shift[1]] as const;
            const rest = [texel[0] * spacing, texel[1] * spacing] as const;
            const centre = scaled(sampleField(field, texel[0], texel[1]));
            const east = scaled(sampleField(field, texel[0] + 1, texel[1]));
            const south = scaled(sampleField(field, texel[0], texel[1] + 1));
            const index = (j * PROBES + i) * 4;

            // Position = rest position + scaled displacement; displacement alone is the second term.
            const wantPosition: Vec3 = [rest[0] + centre[0], centre[1], rest[1] + centre[2]];
            const positionBound = exact ? POSITION_TOLERANCE : POSITION_TOLERANCE + FILTER_TOLERANCE * peakScaled;
            for (let c = 0; c < 3; c++) {
              const positionError = Math.abs(positions[index + c]! - wantPosition[c]!);
              rawPosition = Math.max(rawPosition, positionError);
              worstPosition = Math.max(worstPosition, positionError / positionBound);
              worstDisplacement = Math.max(worstDisplacement, Math.abs(displacements[index + c]! - centre[c]!) / positionBound);
            }
            rangeHeight = Math.max(rangeHeight, Math.abs(centre[1]));

            // Normal from the finite differences of the scaled displacement one texel apart.
            const tangentX: Vec3 = [spacing + east[0] - centre[0], east[1] - centre[1], east[2] - centre[2]];
            const tangentZ: Vec3 = [south[0] - centre[0], south[1] - centre[1], spacing + south[2] - centre[2]];
            let normal: Vec3 = [
              tangentZ[1] * tangentX[2] - tangentZ[2] * tangentX[1],
              tangentZ[2] * tangentX[0] - tangentZ[0] * tangentX[2],
              tangentZ[0] * tangentX[1] - tangentZ[1] * tangentX[0],
            ];
            const length = Math.hypot(...normal);
            normal = normal.map((v) => (normal[1]! < 0 ? -v : v) / length) as Vec3;
            const got: Vec3 = [normals[index]!, normals[index + 1]!, normals[index + 2]!];
            worstLength = Math.max(worstLength, Math.abs(Math.hypot(...got) - 1));
            for (let c = 0; c < 3; c++) worstNormal = Math.max(worstNormal, Math.abs(got[c]! - normal[c]!));

            // Jacobian of the horizontal map.
            const dxdx = (east[0] - centre[0]) / spacing;
            const dzdz = (south[2] - centre[2]) / spacing;
            const dxdz = (south[0] - centre[0]) / spacing;
            const dzdx = (east[2] - centre[2]) / spacing;
            const wantFoam = (1 + dxdx) * (1 + dzdz) - dxdz * dzdx;
            const foamError = Math.abs(foams[index]! - wantFoam);
            rawFoam = Math.max(rawFoam, foamError);
            worstFoam = Math.max(worstFoam, foamError / (exact ? FOAM_TOLERANCE : FOAM_FILTER_TOLERANCE));
            rangeFoam = [Math.min(rangeFoam[0], wantFoam), Math.max(rangeFoam[1], wantFoam)];
          }
        }
      }
      console.info(
        `fft-ocean sample: position ${rawPosition.toExponential(2)} (${worstPosition.toFixed(2)} of its bound), displacement ${worstDisplacement.toFixed(2)} of its bound, normal ${worstNormal.toExponential(2)}, length ${worstLength.toExponential(2)}, foam ${rawFoam.toExponential(2)} (${worstFoam.toFixed(2)} of its bound); height up to ${rangeHeight.toFixed(2)}, foam in [${rangeFoam[0].toFixed(2)}, ${rangeFoam[1].toFixed(2)}]`,
      );
      // The test would pass trivially on a flat sea, or one where nothing folds.
      expect(rangeHeight).toBeGreaterThan(1);
      expect(rangeFoam[0]).toBeLessThan(0.9);
      expect(worstPosition).toBeLessThanOrEqual(1);
      expect(worstDisplacement).toBeLessThanOrEqual(1);
      expect(worstLength).toBeLessThan(1e-4);
      expect(worstNormal).toBeLessThan(NORMAL_TOLERANCE);
      expect(worstFoam).toBeLessThanOrEqual(1);
    } finally {
      probe.dispose();
      ocean.dispose();
    }
  });

  mathTest('the Jacobian correlates negatively with height for the default scales: foam sits on the crests', async (g) => {
    const ocean = await createFftOcean(g);
    const output = target(g, { size: [PROBES, PROBES], format: 'rgba32float' });
    const probe = effect(g, probeShader, { label: 'fft-ocean-correlation-probe' });
    try {
      await fieldAt(g, ocean, 6.4);
      // The default scales of `fftOceanSurfaceUniform`, not the test's own.
      probe.set({ ocean: fftOceanSurfaceUniform(ocean), field: ocean.texture, fieldSampler: ocean.sampler });
      const run = async (mode: number): Promise<Float32Array> => {
        probe.set({ probe: { shift: [0.5, 0.5], mode, _pad: 0 } });
        frame(g, (current) => current.pass(output, probe));
        return output.color.readFloats({ mipLevel: 0, region: 'all' });
      };
      const heights = await run(MODE_DISPLACEMENT);
      const foams = await run(MODE_FOAM);
      const x: number[] = [];
      const y: number[] = [];
      for (let probeIndex = 0; probeIndex < PROBES * PROBES; probeIndex++) {
        x.push(heights[probeIndex * 4 + 1]!);
        y.push(foams[probeIndex * 4]!);
      }
      const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
      const mx = mean(x);
      const my = mean(y);
      let covariance = 0;
      let vx = 0;
      let vy = 0;
      for (let i = 0; i < x.length; i++) {
        covariance += (x[i]! - mx) * (y[i]! - my);
        vx += (x[i]! - mx) ** 2;
        vy += (y[i]! - my) ** 2;
      }
      const correlation = covariance / Math.sqrt(vx * vy);
      console.info(`fft-ocean Jacobian vs height correlation (shader output, 32 x 32 probes): ${correlation.toFixed(2)}`);
      // Low Jacobian values (foam) on high crests: the correlation is clearly negative. With the sign of
      // the horizontal displacement the other way round it is about +0.6.
      expect(correlation).toBeLessThan(-0.3);
    } finally {
      probe.dispose();
      ocean.dispose();
    }
  });
});

// --- The CPU reader ---

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Bilinear sample of the reference field at the rest position (x, z), float64: the patch repeats, and
 * texel (i, j) is centred at ((i + 0.5), (j + 0.5)) * patchSize / N. Unscaled (X, Y, Z).
 */
function referenceSample(field: Float64Array, patchSize: number, x: number, z: number): Vec3 {
  const wrapped = (value: number) => (((value / patchSize) % 1) + 1) % 1;
  const tx = wrapped(x) * N - 0.5;
  const tz = wrapped(z) * N - 0.5;
  const i0 = Math.floor(tx);
  const j0 = Math.floor(tz);
  const fx = tx - i0;
  const fz = tz - j0;
  const at = (i: number, j: number, c: number) => field[(((j + N) % N) * N + ((i + N) % N)) * 3 + c]!;
  const out: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] =
      (1 - fz) * ((1 - fx) * at(i0, j0, c) + fx * at(i0 + 1, j0, c)) +
      fz * ((1 - fx) * at(i0, j0 + 1, c) + fx * at(i0 + 1, j0 + 1, c));
  }
  return out;
}

/** The displacement of the shader: (-X * choppy, Y * height, -Z * choppy). */
function referenceScaled(field: Float64Array, patchSize: number, x: number, z: number): Vec3 {
  const [X, Y, Z] = referenceSample(field, patchSize, x, z);
  return [-X * CHOPPY_SCALE, Y * HEIGHT_SCALE, -Z * CHOPPY_SCALE];
}

/** The rest position that lands on the world point (x, z), found as `gerstnerHeightAt` does (8 iterations). */
function referenceRest(field: Float64Array, patchSize: number, x: number, z: number): [number, number] {
  let restX = x;
  let restZ = z;
  for (let i = 0; i < 8; i++) {
    const d = referenceScaled(field, patchSize, restX, restZ);
    restX -= restX + d[0] - x;
    restZ -= restZ + d[2] - z;
  }
  return [restX, restZ];
}

function referenceHeight(field: Float64Array, patchSize: number, x: number, z: number): number {
  const [restX, restZ] = referenceRest(field, patchSize, x, z);
  return referenceScaled(field, patchSize, restX, restZ)[1];
}

/** Unit normal of the displaced surface at the world point, from central differences one texel apart. */
function referenceNormal(field: Float64Array, patchSize: number, x: number, z: number): Vec3 {
  const [rx, rz] = referenceRest(field, patchSize, x, z);
  const h = patchSize / N;
  const xp = referenceScaled(field, patchSize, rx + h, rz);
  const xm = referenceScaled(field, patchSize, rx - h, rz);
  const zp = referenceScaled(field, patchSize, rx, rz + h);
  const zm = referenceScaled(field, patchSize, rx, rz - h);
  const tangentX: Vec3 = [1 + (xp[0] - xm[0]) / (2 * h), (xp[1] - xm[1]) / (2 * h), (xp[2] - xm[2]) / (2 * h)];
  const tangentZ: Vec3 = [(zp[0] - zm[0]) / (2 * h), (zp[1] - zm[1]) / (2 * h), 1 + (zp[2] - zm[2]) / (2 * h)];
  // normal = tangentZ x tangentX, pointing up
  let n: Vec3 = [
    tangentZ[1] * tangentX[2] - tangentZ[2] * tangentX[1],
    tangentZ[2] * tangentX[0] - tangentZ[0] * tangentX[2],
    tangentZ[0] * tangentX[1] - tangentZ[1] * tangentX[0],
  ];
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const length = Math.hypot(...n);
  return [n[0] / length, n[1] / length, n[2] / length];
}

/** `count` world points spread over -300 .. 300 m (more than a patch, so the wrap is used), the same every run. */
function worldPoints(count: number, salt: number): [number, number][] {
  return Array.from({ length: count }, (_, i) => [(random(i, 0, 100 + salt) * 2 - 1) * 300, (random(i, 1, 100 + salt) * 2 - 1) * 300]);
}

async function until(condition: () => boolean, what: string, timeoutMs = 3000): Promise<void> {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > timeoutMs) throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await sleep(2);
  }
}

/** Spies on the reads of `ocean.texture` (the reader reads raw bytes) and keeps what each one returned. */
function spyOnReads(ocean: FftOcean, onRead?: (arrived: Promise<unknown>) => void) {
  const color = ocean.texture.color;
  const original = color.read.bind(color);
  const spy = vi.spyOn(color, 'read').mockImplementation((...args) => {
    const result = original(...args);
    onRead?.(result);
    return result;
  });
  return {
    spy,
    /** The raw bytes of the n-th read (0-based), once they have arrived. */
    result: async (index: number): Promise<Uint8Array> => {
      await until(() => spy.mock.results.length > index, `read ${index} to start`);
      return (await spy.mock.results[index]!.value) as Uint8Array;
    },
  };
}

/** The floats of raw `rgba16float` bytes, decoded with the reader's own table. */
function decodeHalves(bytes: Uint8Array): Float32Array {
  return Float32Array.from(new Uint16Array(bytes.slice().buffer), (bits) => halfToFloat(bits));
}

/** Encodes `ocean` at `time` and calls `reader.capture` inside the same frame, as an app would. */
function step(g: NodeGpu, ocean: FftOcean, reader: FftOceanReader, time: number): void {
  frame(g, (current) => {
    ocean.encode(current, time);
    reader.capture(current, time);
  });
}

/** An ocean with default options and a reader that holds copies taken at `times`, one read each. */
async function oceanWithCopies(g: NodeGpu, times: number[], rate = 10) {
  const ocean = await createFftOcean(g);
  const reads = spyOnReads(ocean);
  const reader = createFftOceanReader(ocean, { rate });
  for (const [index, time] of times.entries()) {
    step(g, ocean, reader, time);
    await reads.result(index);
    await sleep(5); // the reader stores the result in a later turn
  }
  expect(reader.ready).toBe(true);
  return { ocean, reader, reads };
}

describe('the CPU reader against the CPU reference', () => {
  const TIME = 7.3;

  mathTest('a copy, decoded, equals `ocean.texture` read directly with `readFloats`, value by value', async (g) => {
    const { ocean, reader, reads } = await oceanWithCopies(g, [TIME]);
    try {
      const bytes = await reads.result(0);
      // The raw bytes are what the reader assumes: N * N texels of 4 half floats, rows not padded.
      expect(bytes).toHaveLength(N * N * 4 * 2);
      const copy = decodeHalves(bytes);
      const direct = await ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(copy).toHaveLength(N * N * 4);
      expect(firstDifference(copy, direct)).toBe(-1);
      // And it is the field of the time that was captured: the reference at TIME is close to it.
      const result = compare(copy, reference(DEFAULTS, TIME));
      expect(result.worstRatio).toBeLessThanOrEqual(1);
    } finally {
      reader.dispose();
      ocean.dispose();
    }
  });

  mathTest('at the exact time of a copy, `heightAt` at 64 world points is within 2 cm of the reference', async (g) => {
    const { ocean, reader } = await oceanWithCopies(g, [TIME]);
    try {
      const field = reference(DEFAULTS, TIME);
      let worst = 0;
      let range = [Infinity, -Infinity];
      for (const [x, z] of worldPoints(64, 1)) {
        const want = referenceHeight(field, DEFAULTS.patchSize, x, z);
        worst = Math.max(worst, Math.abs(reader.heightAt(x, z, TIME) - want));
        range = [Math.min(range[0]!, want), Math.max(range[1]!, want)];
      }
      console.info(`fft-ocean reader at the copy time: worst height error ${(worst * 100).toFixed(2)} cm over 64 points; reference heights ${range[0]!.toFixed(2)} .. ${range[1]!.toFixed(2)} m`);
      expect(range[1]! - range[0]!).toBeGreaterThan(1); // not a flat sea
      expect(worst).toBeLessThan(0.02);
    } finally {
      reader.dispose();
      ocean.dispose();
    }
  });

  mathTest('blends two copies in time: halfway between them it is within 5% of the sea rms of the reference at that time', async (g) => {
    const { ocean, reader } = await oceanWithCopies(g, [TIME, TIME + 0.1]);
    try {
      const field = reference(DEFAULTS, TIME + 0.05);
      const points = worldPoints(64, 4);
      let squares = 0;
      let seaSquares = 0;
      for (const [x, z] of points) {
        const error = reader.heightAt(x, z, TIME + 0.05) - referenceHeight(field, DEFAULTS.patchSize, x, z);
        squares += error * error;
        seaSquares += referenceHeight(field, DEFAULTS.patchSize, x, z) ** 2;
      }
      const rms = Math.sqrt(squares / points.length);
      const seaRms = Math.sqrt(seaSquares / points.length);
      console.info(`fft-ocean reader between two copies 0.1 s apart: rms error ${(rms * 100).toFixed(2)} cm, ${((100 * rms) / seaRms).toFixed(2)}% of the sea rms ${seaRms.toFixed(2)} m`);
      expect(rms).toBeLessThan(0.05 * seaRms);
    } finally {
      reader.dispose();
      ocean.dispose();
    }
  });

  mathTest(
    'over 3 simulated seconds at 60 frames per second with rate 10, the error of `heightAt` at the true time stays under 5% of the sea rms',
    async (g) => {
      const FRAMES = 180;
      const sampleFrames = Array.from({ length: 13 }, (_, k) => 13 * (k + 1)); // phases spread over the read interval
      const points = worldPoints(32, 2);
      // The references come first: the loop below is paced in real time.
      const fields = new Map(sampleFrames.map((index) => [index, reference(DEFAULTS, index / 60)]));
      const ocean = await createFftOcean(g);
      // The time noted by the latest `capture` when each read starts is the time the copy is stamped with;
      // `arrived` lists those times in the order the copies arrived. Holding the newest copy means asking
      // the reader for exactly the time of the last one.
      let simTime = 0;
      const startedAt: number[] = [];
      const arrived: number[] = [];
      const reads = spyOnReads(ocean, (result) => {
        const stamp = simTime;
        startedAt.push(stamp);
        void result.then(() => arrived.push(stamp));
      });
      const reader = createFftOceanReader(ocean, { rate: 10 });
      try {
        let errorSquares = 0;
        let holdSquares = 0;
        let seaSquares = 0;
        let worst = 0;
        let samples = 0;
        const start = performance.now();
        for (let index = 0; index < FRAMES; index++) {
          const time = index / 60;
          simTime = time;
          step(g, ocean, reader, time);
          const field = fields.get(index);
          if (field) {
            expect(reader.ready, `the reader has a copy by frame ${index}`).toBe(true);
            const newest = arrived[arrived.length - 1]!;
            for (const [x, z] of points) {
              const want = referenceHeight(field, DEFAULTS.patchSize, x, z);
              const error = reader.heightAt(x, z, time) - want;
              const holdError = reader.heightAt(x, z, newest) - want;
              holdSquares += holdError * holdError;
              errorSquares += error * error;
              seaSquares += want * want;
              worst = Math.max(worst, Math.abs(error));
              samples++;
            }
          }
          const wait = start + ((index + 1) * 1000) / 60 - performance.now();
          if (wait > 0) await sleep(wait);
        }
        const rms = Math.sqrt(errorSquares / samples);
        const holdRms = Math.sqrt(holdSquares / samples);
        const seaRms = Math.sqrt(seaSquares / samples);
        console.info(
          `fft-ocean reader over 3 s at 60 fps, rate 10 (${reads.spy.mock.calls.length} reads, ${samples} samples): ` +
            `rms error ${rms.toFixed(4)} m (${((100 * rms) / seaRms).toFixed(2)}% of the sea rms ${seaRms.toFixed(3)} m), ` +
            `worst ${worst.toFixed(4)} m (${((100 * worst) / seaRms).toFixed(2)}% of it); ` +
            `holding the newest copy instead: rms ${holdRms.toFixed(4)} m (${((100 * holdRms) / seaRms).toFixed(2)}%), ratio ${(rms / holdRms).toFixed(3)}`,
        );
        expect(startedAt.length).toBe(reads.spy.mock.calls.length);
        expect(reads.spy.mock.calls.length).toBeGreaterThanOrEqual(25);
        expect(reads.spy.mock.calls.length).toBeLessThanOrEqual(31);
        expect(rms).toBeLessThan(0.05 * seaRms);
        // Holding the newest copy instead of blending gives an rms of 4% of the sea but a worst of 15%.
        expect(worst).toBeLessThan(0.05 * seaRms);
        // A reader that holds one copy has the error of holding it; the blend must be several times better.
        expect(rms).toBeLessThan(holdRms / 3);
      } finally {
        reader.dispose();
        ocean.dispose();
      }
    },
    120_000,
  );

  mathTest('wraps every patchSize, and `normalAt` is a unit vector within 0.05 of the reference normal', async (g) => {
    const { ocean, reader } = await oceanWithCopies(g, [TIME]);
    try {
      const field = reference(DEFAULTS, TIME);
      let worstWrap = 0;
      let worstLength = 0;
      let worstNormal = 0;
      let leaning = 0;
      for (const [x, z] of worldPoints(64, 3)) {
        const here = reader.heightAt(x, z, TIME);
        worstWrap = Math.max(worstWrap, Math.abs(reader.heightAt(x + DEFAULTS.patchSize, z, TIME) - here), Math.abs(reader.heightAt(x, z - 2 * DEFAULTS.patchSize, TIME) - here));
        const normal = reader.normalAt(x, z, TIME);
        const want = referenceNormal(field, DEFAULTS.patchSize, x, z);
        worstLength = Math.max(worstLength, Math.abs(Math.hypot(...normal) - 1));
        worstNormal = Math.max(worstNormal, Math.hypot(normal[0] - want[0], normal[1] - want[1], normal[2] - want[2]));
        leaning = Math.max(leaning, Math.hypot(want[0], want[2]));
      }
      console.info(`fft-ocean reader: wrap difference ${worstWrap.toExponential(2)} m, normal length error ${worstLength.toExponential(2)}, worst normal difference ${worstNormal.toFixed(4)} (steepest reference normal leans ${leaning.toFixed(2)})`);
      expect(leaning).toBeGreaterThan(0.1); // the normals are not all (0, 1, 0)
      expect(worstWrap).toBeLessThan(1e-4);
      expect(worstLength).toBeLessThan(1e-9);
      expect(worstNormal).toBeLessThan(0.05);
    } finally {
      reader.dispose();
      ocean.dispose();
    }
  });
});

describe('the half float decode of the reader', () => {
  mathTest('`halfToFloat` gives the library\'s float for all 65,536 half values, bit for bit', async (g) => {
    // A 256 x 256 r16float texture holding every 16-bit pattern once, read back as floats by the library.
    const holder = g.device.createTexture({
      kind: '2d',
      size: [256, 256],
      format: 'r16float',
      usage: ['copy_src', 'copy_dst'],
      label: 'fft-ocean-half-values',
    });
    try {
      const patterns = Uint16Array.from({ length: 65536 }, (_, index) => index);
      g.gpu.queue.writeTexture({ texture: holder.gpu }, patterns, { bytesPerRow: 256 * 2 }, [256, 256]);
      const expected = await holder.readFloats({ mipLevel: 0, region: 'all' });
      expect(expected).toHaveLength(65536);
      const raw = await holder.read({ mipLevel: 0, region: 'all' });
      // The texture kept the patterns we wrote (the check is only as good as its input).
      expect(firstDifference(new Uint16Array(raw.slice().buffer), patterns)).toBe(-1);
      const differences: number[] = [];
      for (let bits = 0; bits < 65536; bits++) {
        // Object.is: the same number, the same sign of zero, NaN where the library has NaN.
        if (!Object.is(halfToFloat(bits), expected[bits]!)) differences.push(bits);
      }
      expect(differences.slice(0, 8).map((bits) => bits.toString(16))).toEqual([]);
      expect(halfToFloat(0x3c00)).toBe(1);
      expect(halfToFloat(0xc000)).toBe(-2);
      expect(Object.is(halfToFloat(0x8000), -0)).toBe(true);
      expect(halfToFloat(0x7c00)).toBe(Infinity);
      expect(halfToFloat(0x0001)).toBe(2 ** -24);
      expect(Number.isNaN(halfToFloat(0x7e00))).toBe(true);
    } finally {
      holder.destroy();
    }
  });
});

describe('the CPU reader against the surface the shader draws', () => {
  const TIME = 7.3;

  mathTest(
    '`heightAt` at the position `fftOceanSample` gives for a rest point is the height of that position, also at the most compressed texels',
    async (g) => {
      const { ocean, reader } = await oceanWithCopies(g, [TIME]);
      const output = target(g, { size: [PROBES, PROBES], format: 'rgba32float' });
      const probe = effect(g, probeShader, { label: 'fft-ocean-reader-probe' });
      try {
        probe.set({
          ocean: fftOceanSurfaceUniform(ocean, { height: HEIGHT_SCALE, choppy: CHOPPY_SCALE }),
          field: ocean.texture,
          fieldSampler: ocean.sampler,
        });
        const run = async (shift: [number, number]): Promise<Float32Array> => {
          probe.set({ probe: { shift, mode: MODE_POSITION, _pad: 0 } });
          frame(g, (current) => current.pass(output, probe));
          return output.color.readFloats({ mipLevel: 0, region: 'all' });
        };

        // The Jacobian of every texel as the shader computes it (forward differences one texel apart), from the
        // field the shader samples.
        const field = await ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
        const spacing = ocean.patchSize / N;
        const at = (i: number, j: number): Vec3 => {
          const cell = (((j + N) % N) * N + ((i + N) % N)) * 4;
          return scaled([field[cell]!, field[cell + 1]!, field[cell + 2]!]);
        };
        const jacobian = new Float64Array(N * N);
        for (let j = 0; j < N; j++) {
          for (let i = 0; i < N; i++) {
            const c = at(i, j);
            const east = at(i + 1, j);
            const south = at(i, j + 1);
            jacobian[j * N + i] = (1 + (east[0] - c[0]) / spacing) * (1 + (south[2] - c[2]) / spacing) - ((south[0] - c[0]) / spacing) * ((east[2] - c[2]) / spacing);
          }
        }
        const order = Array.from({ length: N * N }, (_, index) => index).sort((a, b) => jacobian[a]! - jacobian[b]!);
        const lowest = order.slice(0, 8);

        interface Worst {
          error: number;
          rest: [number, number];
          position: Vec3;
          jacobian: number;
          label: string;
        }
        const worst: Worst = { error: 0, rest: [0, 0], position: [0, 0, 0], jacobian: NaN, label: 'none' };
        const worstAtMinimum: Worst = { error: 0, rest: [0, 0], position: [0, 0, 0], jacobian: NaN, label: 'none' };
        let count = 0;
        const check = (label: string, texelX: number, texelZ: number, position: Vec3, record: Worst) => {
          const error = Math.abs(reader.heightAt(position[0], position[2], TIME) - position[1]);
          count++;
          if (error >= record.error) {
            Object.assign(record, {
              error,
              rest: [(texelX + 0.5) * spacing, (texelZ + 0.5) * spacing],
              position,
              jacobian: jacobian[texelZ * N + texelX]!,
              label,
            });
          }
        };

        // 1024 probes of the grid, at texel centres (8 i + 3, 8 j + 3).
        const positions = await run([0.5, 0.5]);
        for (let j = 0; j < PROBES; j++) {
          for (let i = 0; i < PROBES; i++) {
            const index = (j * PROBES + i) * 4;
            check(`grid probe (${i}, ${j})`, 8 * i + 3, 8 * j + 3, [positions[index]!, positions[index + 1]!, positions[index + 2]!], worst);
          }
        }
        // The 8 texels with the lowest Jacobian of the patch, each placed under probe (0, 0) by a shift.
        for (const [rank, texel] of lowest.entries()) {
          const texelX = texel % N;
          const texelZ = Math.floor(texel / N);
          const one = await run([texelX + 0.5 - 3, texelZ + 0.5 - 3]);
          const position: Vec3 = [one[0]!, one[1]!, one[2]!];
          check(`lowest Jacobian #${rank + 1}, texel (${texelX}, ${texelZ})`, texelX, texelZ, position, rank === 0 ? worstAtMinimum : worst);
          if (rank === 0) check('lowest Jacobian #1, texel', texelX, texelZ, position, worst);
        }
        const describe = (record: Worst) =>
          `${(record.error * 1e6).toFixed(1)} um at ${record.label}, rest (${record.rest[0].toFixed(1)}, ${record.rest[1].toFixed(1)}) m, drawn position (${record.position.map((v) => v.toFixed(2)).join(', ')}), Jacobian ${record.jacobian.toFixed(3)}`;
        console.info(
          `fft-ocean reader vs drawn surface at ${TIME} s, ${count} points (1024 grid probes and the 8 lowest-Jacobian texels; lowest Jacobian of the patch ${jacobian[lowest[0]!]!.toFixed(3)}): ` +
            `worst ${describe(worst)}; at the most compressed texel ${describe(worstAtMinimum)}`,
        );
        expect(jacobian[lowest[0]!]!).toBeLessThan(0.9); // the patch has compressed crests: not a trivial test
        expect(worstAtMinimum.error).toBeLessThan(0.02);
        expect(worst.error).toBeLessThan(0.02);
      } finally {
        probe.dispose();
        reader.dispose();
        ocean.dispose();
      }
    },
  );
});
