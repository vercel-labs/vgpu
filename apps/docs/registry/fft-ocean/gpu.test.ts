/**
 * Field tests of the FFT ocean on the native adapter: the 256 x 256 field read back from `texture`
 * is compared with a CPU reference written from `decisions.md` D2 (not from the WGSL), and
 * `fftOceanSample` is run through `sample-probe.wgsl` and compared with the same field on the CPU.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import { createFftOcean, fftOceanSurfaceUniform, type FftOcean, type FftOceanOptions } from './fft-ocean';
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
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  mathTests++;
  it(name, async (context) => {
    if (!gpu) {
      context.skip(
        `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} maths tests of this file (field vs CPU reference, seekable, deterministic, mean, set, direction of travel, sample, Jacobian) were skipped, not run`,
      );
    }
    await body(gpu!);
  });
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
