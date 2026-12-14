/**
 * Field tests of the FFT ocean on the native adapter: the 256 x 256 field read back from `texture`
 * is compared with a CPU reference written from the contract (`reference.ts`, not from the WGSL), and
 * `fftOceanSample` is run through `sample-probe.wgsl` and compared with the same field on the CPU.
 * The wave cascades (`createFftOceanCascades`, band, small-wave cutoff and seed) are checked the same
 * way, and `cascades-probe.wgsl` runs the three cascade functions of `fft-ocean.wgsl`.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import {
  createFftOcean,
  createFftOceanCascades,
  createFftOceanReader,
  fftOceanCascadesLostVarianceCpu,
  fftOceanCascadesSlopeVariance,
  fftOceanCascadesUniform,
  fftOceanSurfaceUniform,
  halfToFloat,
  type FftOcean,
  type FftOceanCascades,
  type FftOceanCascadesOptions,
  type FftOceanOptions,
  type FftOceanReader,
} from './fft-ocean';
import cascadesProbeShader from './cascades-probe.wgsl';
import todayInitShader from './fixtures/spectrum-init-today.wgsl';
import {
  N,
  cascadePlan,
  cascadesDisplacement,
  cascadesFade,
  cascadesFadeRange,
  cascadesSample,
  edgeMargin,
  forwardSpectrum,
  gauss,
  phillips,
  random,
  reference,
  referenceMeanSquareHeight,
  referenceSpectrum,
  waveVector,
  type CascadeInput,
  type ReferenceOptions,
  type SeaValues,
} from './reference';
import lostVarianceProbeShader from './lost-variance-probe.wgsl';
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

/**
 * Registers a test that needs the native adapter; without one it is skipped with a message that counts them.
 * With `skipOnLlvmpipe`, the test is also skipped on llvmpipe (the software adapter of the docker-gpu job of CI),
 * with that reason in its name.
 */
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout?: number, skipOnLlvmpipe?: string): void {
  mathTests++;
  it(skipOnLlvmpipe ? `${name} [skipped on llvmpipe: ${skipOnLlvmpipe}]` : name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(
        `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} maths tests of this file (field vs CPU reference, seekable, deterministic, mean, set, direction of travel, sample, Jacobian) were skipped, not run`,
      );
    }
    if (skipOnLlvmpipe && /llvmpipe/i.test(gpu!.adapter.name)) context.skip(`llvmpipe: ${skipOnLlvmpipe}`);
    await body(gpu!);
  }, timeout);
}

const DEFAULTS = { windDirection: [Math.cos((18 * Math.PI) / 180), Math.sin((18 * Math.PI) / 180)] as [number, number], windSpeed: 24, amplitude: 4, patchSize: 265 };

// The CPU reference lives in `reference.ts` (float64, written from the contract, not from the WGSL).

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
/**
 * Half floats below 2^-14 are subnormal and 2^-24 apart, so a stored value near zero is off by up to a
 * whole step (a truncating GPU) whatever the arithmetic did. A field with a small peak (the 27 m cascade
 * peaks near 0.003, where 2e-5 of the peak is 6e-8, one step) gets this as its floor: two steps.
 */
const SUBNORMAL_FLOOR = 2 ** -23;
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
      const bound = RELATIVE_TOLERANCE * Math.abs(want) + Math.max(PEAK_FLOOR * peak, SUBNORMAL_FLOOR);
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
  }, 180_000); // about 3e8 operations of cross-correlation on the CPU: it passed 50 s once on a loaded machine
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
        for (let index = 0; index < FRAMES; index++) {
          // Each frame lasts at least 1/60 s from its own start, and the next one waits for it (as
          // requestAnimationFrame does): after a stall of the machine the loop does not run the missed
          // frames back to back to catch up. Those frames never yielded, so no read could arrive during
          // them, and simulated time ran ahead of the reads (a 400 ms stall gave a worst of 25%).
          const frameStart = performance.now();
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
          await sleep(Math.max(0, frameStart + 1000 / 60 - performance.now()));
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
    'paced in real time, its worst error measured 3.84% and then 13.15% of the sea rms in two runs',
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

// ---------------------------------------------------------------------------------------------
// band, smallWaveCutoff and seed of a single field (`meta.ts` `derivation.equations`)
// ---------------------------------------------------------------------------------------------

/** `createFftOcean` of this checkout, but with `fixtures/spectrum-init-today.wgsl`: the spectrum shader as it was before band, cutoff and seed. */
let todayModule: Promise<typeof import('./fft-ocean')> | undefined;
function createToday(g: NodeGpu, options: FftOceanOptions): Promise<FftOcean> {
  todayModule ??= (async () => {
    // A second instance of `fft-ocean.ts` (the `?today` query is another module id), whose import of the
    // spectrum shader is the old one. Everything else it imports is shared with the instance under test.
    vi.doMock('./passes/spectrum-init.wgsl', () => ({ default: todayInitShader }));
    try {
      const specifier = './fft-ocean.ts?today';
      return (await import(/* @vite-ignore */ specifier)) as typeof import('./fft-ocean');
    } finally {
      vi.doUnmock('./passes/spectrum-init.wgsl');
    }
  })();
  return todayModule.then((module) => module.createFftOcean(g, options));
}

async function todayAt(g: NodeGpu, options: FftOceanOptions, time: number, change?: FftOceanOptions): Promise<Float32Array> {
  const ocean = await createToday(g, options);
  try {
    if (change) ocean.set(change);
    return await fieldAt(g, ocean, time);
  } finally {
    ocean.dispose();
  }
}

function rms(values: ArrayLike<number>, stride: number, channel: number): number {
  let sum = 0;
  for (let cell = 0; cell < N * N; cell++) sum += values[cell * stride + channel]! ** 2;
  return Math.sqrt(sum / (N * N));
}

/** Distance between two neighbouring half floats around `value` (a decoded half): 2^-24 below 2^-14, else 2^(exponent - 10). */
function halfStep(value: number): number {
  const magnitude = Math.abs(value);
  return magnitude < 2 ** -14 ? 2 ** -24 : 2 ** (Math.floor(Math.log2(magnitude)) - 10);
}

/**
 * How two read-back fields differ: the share of texels with any channel different, and the largest difference in
 * half-float steps (of the larger of the two values, so a neighbour across a power of two counts as one).
 */
function compareFields(a: Float32Array, b: Float32Array): { differing: number; share: number; worstSteps: number } {
  let differing = 0;
  let worstSteps = 0;
  for (let texel = 0; texel < N * N; texel++) {
    let differs = false;
    for (let c = 0; c < 4; c++) {
      const x = a[texel * 4 + c]!;
      const y = b[texel * 4 + c]!;
      if (x === y) continue;
      differs = true;
      worstSteps = Math.max(worstSteps, Math.abs(x - y) / halfStep(Math.max(Math.abs(x), Math.abs(y))));
    }
    if (differs) differing++;
  }
  return { differing, share: differing / (N * N), worstSteps };
}

/** rms(a - b) / rms(a) of the Y channels of two read-back fields. */
function relativeDifferenceY(a: Float32Array, b: Float32Array): number {
  let diff = 0;
  let norm = 0;
  for (let cell = 0; cell < N * N; cell++) {
    diff += (a[cell * 4 + 1]! - b[cell * 4 + 1]!) ** 2;
    norm += a[cell * 4 + 1]! ** 2;
  }
  return Math.sqrt(diff / norm);
}

/**
 * Smallest relative distance between the |k| of a cell and a band edge that the tests accept. The GPU computes |k| in
 * f32 (relative error of a few parts in 10^7), the reference in f64: a cell this far from the edge is on the same side
 * in both. The default [265, 43, 7] has its nearest cells 2.0e-4 away (patch 265, edge 13 pi / 43) and 9.1e-5 away
 * (patch 43, edge 13 pi / 7), the band [0.5, 2] of 265 m 3.3e-4 and 9.0e-5 (all measured): 3 times this number or more.
 */
const EDGE_MARGIN = 3e-5;

function expectMatchesReference(label: string, field: Float32Array, options: ReferenceOptions, time: number, minimumPeak = 0.01): void {
  const result = compare(field, reference(options, time));
  console.info(`fft-ocean ${label}: peak ${result.peak.toFixed(5)}, max abs error ${result.maxAbs.toExponential(2)}, rms relative ${result.relativeRms.toExponential(2)}, worst/tolerance ${result.worstRatio.toFixed(2)}`);
  expect(result.peak, `${label}: the reference is not trivially zero`).toBeGreaterThan(minimumPeak);
  expect(result.worstRatio, `${label}: worst error over its tolerance`).toBeLessThanOrEqual(1);
  expect(result.relativeRms, `${label}: rms error`).toBeLessThan(RMS_TOLERANCE);
  expect(result.maxW).toBe(0);
}

describe('band, small-wave cutoff and seed of one field', () => {
  mathTest('band [0.5, 2]: the cells outside it carry nothing and the field equals the reference', async (g) => {
    const band: [number, number] = [0.5, 2];
    const options = { ...DEFAULTS, band };
    // The GPU tests |k| in f32 and the reference in f64: no cell may lie near an edge (see `EDGE_MARGIN`).
    expect(edgeMargin(DEFAULTS.patchSize, band[0])).toBeGreaterThan(EDGE_MARGIN);
    expect(edgeMargin(DEFAULTS.patchSize, band[1])).toBeGreaterThan(EDGE_MARGIN);
    const time = 5.5;
    const field = await fresh(g, options, time);
    expectMatchesReference('band [0.5, 2]', field, options, time);

    // The spectrum of the stored field (forward transform of (-1)^(x+z) Y) against the reference spectrum:
    // inside the band the cells are the reference's, outside they are zero up to the rounding of the storage.
    const got = forwardSpectrum(field, 4, 1);
    const want = referenceSpectrum(options, time);
    const unbanded = referenceSpectrum(DEFAULTS, time);
    let inside = 0;
    let outside = 0;
    let insideError = 0;
    let unbandedOutside = 0;
    let cellsInside = 0;
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const [kx, kz] = waveVector(x, z, DEFAULTS.patchSize);
        const k = Math.hypot(kx, kz);
        const cell = z * N + x;
        const energy = got.re[cell]! ** 2 + got.im[cell]! ** 2;
        if (k >= band[0] && k < band[1]) {
          cellsInside++;
          inside += energy;
          insideError += (got.re[cell]! - want.re[1][cell]!) ** 2 + (got.im[cell]! - want.im[1][cell]!) ** 2;
        } else {
          outside += energy;
          unbandedOutside += unbanded.re[1][cell]! ** 2 + unbanded.im[1][cell]! ** 2;
        }
      }
    }
    console.info(`fft-ocean band [0.5, 2]: ${cellsInside} cells inside; energy outside / inside ${(outside / inside).toExponential(2)} (the unbanded spectrum has ${(unbandedOutside / inside).toExponential(2)} outside the band); rms error of the cells inside ${Math.sqrt(insideError / inside).toExponential(2)}`);
    expect(cellsInside).toBeGreaterThan(10_000);
    expect(unbandedOutside / inside, 'the test would pass on a field that ignores the band').toBeGreaterThan(0.01);
    expect(outside / inside).toBeLessThan(1e-5);
    expect(Math.sqrt(insideError / inside)).toBeLessThan(2e-3);
  });

  mathTest('a band between two rings of cells, or above the grid, gives a flat field without an error', async (g) => {
    // |k| of the cells of a 265 m patch: 2 pi / 265 * sqrt(a^2 + b^2); no integer sum of two squares is 0.30 .. 0.99, so [0.30, 0.99] cells...
    // Cells are 0.02371 rad/m apart: the band [0.0240, 0.0245] lies between the rings of 1 cell (0.02371) and sqrt(2) cells (0.03353).
    const between = await fresh(g, { band: [0.0240, 0.0245] }, 3);
    const above = await fresh(g, { band: [(182 * 2 * Math.PI) / 265, Infinity] }, 3);
    for (const [name, field] of [['between two rings', between], ['above the grid', above]] as const) {
      let peak = 0;
      for (let cell = 0; cell < N * N; cell++) for (let c = 0; c < 4; c++) peak = Math.max(peak, Math.abs(field[cell * 4 + c]!));
      expect(peak, name).toBe(0);
    }
  });

  const todayCases: { name: string; options: FftOceanOptions; time: number; change?: FftOceanOptions }[] = [
    { name: 'default options, t = 7.3 s', options: {}, time: 7.3 },
    { name: 'other wind, amplitude and patch (wind [0.3, -1], 15 m/s, amplitude 2, patch 120 m), t = 3.1 s', options: { windDirection: [0.3, -1], windSpeed: 15, amplitude: 2, patchSize: 120 }, time: 3.1 },
    { name: 'band [0, Infinity] and seed 0 given explicitly, t = 2 s', options: { band: [0, Infinity], seed: 0 }, time: 2 },
    { name: 'default cutoff follows set({ patchSize: 180 }), t = 1.5 s', options: {}, time: 1.5, change: { patchSize: 180 } },
  ];
  for (const { name, options, time, change } of todayCases) {
    mathTest(`with the defaults the field equals the field before cascades up to rounding (within one half-float step, under 1% of texels differ): ${name}`, async (g) => {
      // `options` goes to both; the old spectrum shader ignores band, cutoff and seed, so what it gets is the field before cascades.
      // Reading the seed and the cutoff from the uniform changes the compiler's rounding of a few texels (about 90 of 65,536 texels measured).
      const today = await todayAt(g, options, time, change);
      const ocean = await createFftOcean(g, options);
      try {
        if (change) ocean.set(change);
        const now = await fieldAt(g, ocean, time);
        expect(rms(today, 4, 1), 'the field before cascades is not trivially zero').toBeGreaterThan(1e-3);
        const { differing, share, worstSteps } = compareFields(now, today);
        console.info(`fft-ocean defaults against the field before cascades (${name}): ${differing} of ${N * N} texels differ (${(share * 100).toFixed(3)}%), by at most ${worstSteps} half-float steps`);
        expect(worstSteps, 'the largest difference, in half-float steps').toBeLessThanOrEqual(1);
        expect(share, 'the share of texels that differ at all').toBeLessThan(0.01);
      } finally {
        ocean.dispose();
      }
    });
  }

  mathTest('the fixture is the old spectrum shader: it ignores band, cutoff and seed that the new one honours', async (g) => {
    const plain = await todayAt(g, {}, 4);
    const given = await todayAt(g, { band: [0.5, 2], smallWaveCutoff: 3, seed: 7 }, 4);
    expect(firstDifference(plain, given)).toBe(-1);
    const now = await fresh(g, { band: [0.5, 2], smallWaveCutoff: 3, seed: 7 }, 4);
    expect(relativeDifferenceY(plain, now)).toBeGreaterThan(0.5);
  });

  mathTest('seeds 0 and 1 with otherwise equal options give different fields, each equal to the reference for its seed', async (g) => {
    const time = 4;
    const seed0 = await fresh(g, { seed: 0 }, time);
    const seed1 = await fresh(g, { seed: 1 }, time);
    const last = await fresh(g, { seed: 4294967295 }, time);
    const difference = relativeDifferenceY(seed0, seed1);
    console.info(`fft-ocean seeds 0 and 1: relative difference of Y ${difference.toFixed(2)}; rms Y ${rms(seed0, 4, 1).toFixed(4)} and ${rms(seed1, 4, 1).toFixed(4)}`);
    expect(difference).toBeGreaterThan(0.5);
    expect(firstDifference(seed0, await fresh(g, {}, time))).toBe(-1);
    expectMatchesReference('seed 0', seed0, { ...DEFAULTS, seed: 0 }, time);
    expectMatchesReference('seed 1', seed1, { ...DEFAULTS, seed: 1 }, time);
    expectMatchesReference('seed 4294967295', last, { ...DEFAULTS, seed: 4294967295 }, time);
  });

  mathTest('smallWaveCutoff replaces patchSize / 2000, stays after set({ patchSize }) and changes with set({ smallWaveCutoff })', async (g) => {
    const time = 2.2;
    const given = { ...DEFAULTS, smallWaveCutoff: 3 };
    // The cutoff has to matter, or the comparisons below prove nothing.
    const cpuDifference = (() => {
      const a = reference(DEFAULTS, time);
      const b = reference(given, time);
      let diff = 0;
      let norm = 0;
      for (let i = 0; i < a.length; i++) {
        diff += (a[i]! - b[i]!) ** 2;
        norm += a[i]! ** 2;
      }
      return Math.sqrt(diff / norm);
    })();
    expect(cpuDifference, 'the cutoff changes the field by far more than the comparison tolerance').toBeGreaterThan(0.02);
    const ocean = await createFftOcean(g, { smallWaveCutoff: 3 });
    try {
      expectMatchesReference('smallWaveCutoff 3', await fieldAt(g, ocean, time), given, time);
      ocean.set({ patchSize: 120 });
      expectMatchesReference('smallWaveCutoff 3 after set({ patchSize: 120 })', await fieldAt(g, ocean, time), { ...given, patchSize: 120 }, time);
      ocean.set({ smallWaveCutoff: 1.5 });
      expectMatchesReference('set({ smallWaveCutoff: 1.5 })', await fieldAt(g, ocean, time), { ...given, patchSize: 120, smallWaveCutoff: 1.5 }, time);
    } finally {
      ocean.dispose();
    }
    // Never given: set({ smallWaveCutoff }) starts it, and a later set({ patchSize }) keeps it.
    const late = await createFftOcean(g);
    try {
      late.set({ smallWaveCutoff: 2 });
      late.set({ patchSize: 150 });
      expectMatchesReference('cutoff given late, then patch 150', await fieldAt(g, late, time), { ...DEFAULTS, patchSize: 150, smallWaveCutoff: 2 }, time);
    } finally {
      late.dispose();
    }
  });

  mathTest('set({ band, seed }) rebuilds the spectrum: the field is the reference for the new options', async (g) => {
    const time = 3.3;
    const ocean = await createFftOcean(g);
    try {
      await fieldAt(g, ocean, time);
      ocean.set({ band: [0.5, 2], seed: 5 });
      expectMatchesReference('set({ band: [0.5, 2], seed: 5 })', await fieldAt(g, ocean, time), { ...DEFAULTS, band: [0.5, 2], seed: 5 }, time);
    } finally {
      ocean.dispose();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The cascades (`meta.ts` `derivation.equations`)
// ---------------------------------------------------------------------------------------------

const CASCADES_DEFAULT: CascadeInput = { patchSizes: [265, 43, 7], windDirection: DEFAULTS.windDirection, windSpeed: 24, amplitude: 4 };
/**
 * Other options. Patches of 243, 81 and 27 m (ratio 3, 3): a point `(243 / 512) * (2 m + 1)` metres from the
 * origin is the centre of a texel in all three fields, so the filter returns stored texels there.
 */
const CASCADES_OTHER: CascadeInput = { patchSizes: [243, 81, 27], windDirection: [0.3, -1], windSpeed: 15, amplitude: 2, smallWaveCutoff: 0.05 };

/** The three fields must not have a cell on a band edge, or the f32 band test of the GPU and the f64 one of the reference may disagree. */
function expectEdgesClear(input: CascadeInput): void {
  for (const options of cascadePlan(input)) {
    for (const edge of options.band!) if (Number.isFinite(edge) && edge > 0) expect(edgeMargin(options.patchSize, edge), `a cell of patch ${options.patchSize} lies on the band edge ${edge}`).toBeGreaterThan(EDGE_MARGIN);
  }
}

/** Encodes the three cascades at `time` in one frame and reads the three textures. */
async function cascadeFields(g: NodeGpu, sea: FftOceanCascades, time: number): Promise<Float32Array[]> {
  frame(g, (current) => sea.encode(current, time));
  return Promise.all(sea.cascades.map((field) => field.texture.color.readFloats({ mipLevel: 0, region: 'all' })));
}

async function freshCascades(g: NodeGpu, input: FftOceanCascadesOptions, time: number): Promise<Float32Array[]> {
  const sea = await createFftOceanCascades(g, input);
  try {
    return await cascadeFields(g, sea, time);
  } finally {
    sea.dispose();
  }
}

/** Energy of the stored field against Parseval on the reference spectrum: mean of Y^2 = sum |h|^2 / N^4. */
const ENERGY_TOLERANCE = 2e-3;

describe('the cascades against the CPU reference', () => {
  const cases = [
    { name: 'default options, t = 3.7 s', input: CASCADES_DEFAULT, time: 3.7 },
    { name: 'patches 243, 81, 27 m, other wind, amplitude and cutoff, t = 1.9 s', input: CASCADES_OTHER, time: 1.9 },
  ];
  for (const { name, input, time } of cases) {
    mathTest(`each cascade's field equals the reference for its options, and its energy is the reference's: ${name}`, async (g) => {
      expectEdgesClear(input);
      const plan = cascadePlan(input);
      const fields = await freshCascades(g, input, time);
      for (const [i, options] of plan.entries()) {
        expectMatchesReference(`cascade ${i} (patch ${options.patchSize} m, band [${options.band!.map((v) => v.toPrecision(5)).join(', ')}), seed ${options.seed})`, fields[i]!, options, time, 1e-3);
        const meanSquare = rms(fields[i]!, 4, 1) ** 2;
        const want = referenceMeanSquareHeight(options, time);
        console.info(`fft-ocean cascade ${i} energy: mean Y^2 ${meanSquare.toExponential(4)} against ${want.toExponential(4)} (${(((meanSquare - want) / want) * 100).toFixed(4)} %)`);
        expect(Math.abs(meanSquare - want) / want, `cascade ${i} mean Y^2`).toBeLessThan(ENERGY_TOLERANCE);
      }
    });
  }

  mathTest('each cascade holds only its band: the spectrum of its field is zero outside it', async (g) => {
    const time = 2.4;
    const plan = cascadePlan(CASCADES_DEFAULT);
    const fields = await freshCascades(g, CASCADES_DEFAULT, time);
    for (const [i, options] of plan.entries()) {
      const [kMin, kMax] = options.band!;
      const got = forwardSpectrum(fields[i]!, 4, 1);
      let inside = 0;
      let outside = 0;
      for (let z = 0; z < N; z++) {
        for (let x = 0; x < N; x++) {
          // The Nyquist row and column are not Hermitian: their transform is half of the cell and its mirror.
          if (x === 0 || z === 0) continue;
          const [kx, kz] = waveVector(x, z, options.patchSize);
          const k = Math.hypot(kx, kz);
          const energy = got.re[z * N + x]! ** 2 + got.im[z * N + x]! ** 2;
          if (k >= kMin && k < kMax) inside += energy;
          else outside += energy;
        }
      }
      console.info(`fft-ocean cascade ${i}: energy outside its band / inside ${(outside / inside).toExponential(2)}`);
      expect(inside).toBeGreaterThan(0);
      expect(outside / inside, `cascade ${i}`).toBeLessThan(1e-5);
    }
  });

  mathTest('the three fields are independent: seed i, not the same random numbers', async (g) => {
    const time = 3.7;
    const plan = cascadePlan(CASCADES_DEFAULT);
    const fields = await freshCascades(g, CASCADES_DEFAULT, time);
    // Cascade 1 given seed 0 would be a different sea: the reference for that is far from what the GPU holds.
    for (const i of [1, 2]) {
      const sameSeed = reference({ ...plan[i]!, seed: 0 }, time);
      const result = compare(fields[i]!, sameSeed);
      expect(result.relativeRms, `cascade ${i} with seed 0`).toBeGreaterThan(0.5);
    }
  });

  mathTest('set() reaches the three fields: after set(...) each cascade is the reference for the new options and equals a fresh sea texel for texel', async (g) => {
    const time = 2.8;
    expectEdgesClear(CASCADES_OTHER);
    const sea = await createFftOceanCascades(g, CASCADES_DEFAULT);
    try {
      await cascadeFields(g, sea, time);
      sea.set({ ...CASCADES_OTHER });
      expect(sea.patchSizes).toEqual([243, 81, 27]);
      const fields = await cascadeFields(g, sea, time);
      const plan = cascadePlan(CASCADES_OTHER);
      for (const [i, options] of plan.entries()) expectMatchesReference(`after set, cascade ${i}`, fields[i]!, options, time, 1e-3);
      const freshFields = await freshCascades(g, CASCADES_OTHER, time);
      for (let i = 0; i < 3; i++) expect(firstDifference(fields[i]!, freshFields[i]!), `cascade ${i} against a fresh sea`).toBe(-1);

      // One option at a time: the wind direction alone must reach the three fields.
      sea.set({ windDirection: [-0.5, 1] });
      const turned = await cascadeFields(g, sea, time);
      const turnedPlan = cascadePlan({ ...CASCADES_OTHER, windDirection: [-0.5, 1] });
      for (const [i, options] of turnedPlan.entries()) expectMatchesReference(`after set({ windDirection }), cascade ${i}`, turned[i]!, options, time, 1e-3);
    } finally {
      sea.dispose();
    }
  });
});

// --- The WGSL of section 5, through cascades-probe.wgsl ---

const CASCADE_PROBE_MODES = { position: 0, normal: 1, foam: 2, displacement: 3, fade: 4, singlePosition: 5, singleNormal: 6, singleFoam: 7, fadeRange: 8 };
const PROBE_COUNT = 64;

/** Runs `cascades-probe.wgsl` on the three textures of `sea`, which must have been encoded. */
function cascadesProbe(g: NodeGpu, sea: FftOceanCascades, scale: { height: number; choppy: number; weights: [number, number, number] }) {
  const output = target(g, { size: [8, 8], format: 'rgba32float' });
  const probe = effect(g, cascadesProbeShader, { label: 'fft-ocean-cascades-probe' });
  probe.set({
    sea: fftOceanCascadesUniform(sea, scale),
    field0: sea.cascades[0].texture,
    field1: sea.cascades[1].texture,
    field2: sea.cascades[2].texture,
    fieldSampler: sea.sampler,
  });
  return {
    /** The 64 texels as `[x, y, z]`, one per point. */
    async run(mode: number, weights: [number, number, number], points: [number, number, number][]): Promise<Vec3[]> {
      probe.set({ probe: { weights, mode, points: points.map(([x, z, footprint]) => [x, z, footprint, 0]) } });
      frame(g, (current) => current.pass(output, probe));
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      return points.map((_, i) => [floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!] as Vec3);
    },
    dispose: () => probe.dispose(),
  };
}

/** 64 points in -60 .. 60 m (negative values use the wrap), the same every run; z of each is the footprint. */
function probePoints(salt: number): [number, number, number][] {
  return Array.from({ length: PROBE_COUNT }, (_, i) => [
    Math.fround((random(i, 0, 300 + salt) * 2 - 1) * 60),
    Math.fround((random(i, 1, 300 + salt) * 2 - 1) * 60),
    0.1,
  ]);
}

/** Points at the centre of a texel of all three fields of `CASCADES_OTHER`: `(243 / 512) * (2 m + 1)`, m in -60 .. 59. */
function centrePoints(): [number, number, number][] {
  const spot = (i: number, salt: number) => Math.fround((243 / 512) * (2 * (Math.floor(random(i, salt, 400) * 120) - 60) + 1));
  return Array.from({ length: PROBE_COUNT }, (_, i) => [spot(i, 0), spot(i, 1), 0.1]);
}

const seaOf = (sea: FftOceanCascades, scale: { height: number; choppy: number; weights: [number, number, number] }): SeaValues => ({
  patchSizes: sea.patchSizes,
  heightScale: scale.height,
  weights: scale.weights,
  choppyScale: scale.choppy,
});

/** Largest `|scaled displacement|` of a field, over its texels: the scale of the filter's rounding. */
function peakScaledOf(field: Float32Array, scale: { height: number; choppy: number }): number {
  let peak = 0;
  for (let cell = 0; cell < N * N; cell++) {
    peak = Math.max(peak, Math.abs(field[cell * 4]!) * scale.choppy, Math.abs(field[cell * 4 + 1]!) * scale.height, Math.abs(field[cell * 4 + 2]!) * scale.choppy);
  }
  return peak;
}

const worstDifference = (got: Vec3[], want: Vec3[]): number => Math.max(...got.flatMap((v, i) => v.map((c, k) => Math.abs(c - want[i]![k]!))));

describe('the cascade functions of fft-ocean.wgsl', () => {
  const SCALE = { height: 34, choppy: 14 };
  const encodeTime = 6.4;
  // At texel centres of all three fields nothing is filtered: the f32 arithmetic of the sum is all that is left (measured
  // 5e-6 m for the position, 3e-7 for the normal and the Jacobian), so these bounds are 4 and 300 times that.
  const EXACT_POSITION_TOLERANCE = 2e-5;
  const EXACT_DERIVATIVE_TOLERANCE = 1e-4;

  mathTest('with weights (1, 0, 0) fftOceanCascadesSample is within 1e-5 of fftOceanSample of field 0, whatever sea.weights says', async (g) => {
    const sea = await createFftOceanCascades(g, CASCADES_DEFAULT);
    // `sea.weights` is not used by the sample: it is set to something else on purpose.
    const probe = cascadesProbe(g, sea, { ...SCALE, weights: [0.3, 0.6, 0.9] });
    try {
      await cascadeFields(g, sea, encodeTime);
      const points = probePoints(1);
      const weights: [number, number, number] = [1, 0, 0];
      const cascade = {
        position: await probe.run(CASCADE_PROBE_MODES.position, weights, points),
        normal: await probe.run(CASCADE_PROBE_MODES.normal, weights, points),
        foam: await probe.run(CASCADE_PROBE_MODES.foam, weights, points),
      };
      const single = {
        position: await probe.run(CASCADE_PROBE_MODES.singlePosition, weights, points),
        normal: await probe.run(CASCADE_PROBE_MODES.singleNormal, weights, points),
        foam: await probe.run(CASCADE_PROBE_MODES.singleFoam, weights, points),
      };
      const position = worstDifference(cascade.position, single.position);
      const normal = worstDifference(cascade.normal, single.normal);
      const foam = Math.max(...cascade.foam.map((v, i) => Math.abs(v[0] - single.foam[i]![0])));
      console.info(`fft-ocean cascades (1, 0, 0) vs fftOceanSample: position ${position.toExponential(2)}, normal ${normal.toExponential(2)}, foam ${foam.toExponential(2)}`);
      // The sample is not trivial: the sea moves points and tilts normals.
      expect(Math.max(...single.position.map((v, i) => Math.abs(v[1])))).toBeGreaterThan(0.5);
      expect(Math.min(...single.foam.map((v) => v[0]))).toBeLessThan(1.0);
      expect(position).toBeLessThan(1e-5);
      expect(normal).toBeLessThan(1e-5);
      expect(foam).toBeLessThan(1e-5);
    } finally {
      probe.dispose();
      sea.dispose();
    }
  });

  // Tolerances. At texel centres of every field the filter returns the stored texel: only f32 arithmetic is left. Elsewhere the GPU
  // interpolates in reduced precision (see `FILTER_TOLERANCE` above); the derivatives take differences of two filtered values one
  // texel apart, so the normal and the Jacobian get the bounds of the single-field test (`NORMAL_TOLERANCE`, `FOAM_FILTER_TOLERANCE`).
  const sampleCases: { name: string; input: CascadeInput; points: () => [number, number, number][]; exact: boolean; weights: [number, number, number]; seaWeights: [number, number, number] }[] = [
    { name: 'texel centres of all three fields, weights (1, 1, 1)', input: CASCADES_OTHER, points: centrePoints, exact: true, weights: [1, 1, 1], seaWeights: [1, 1, 0] },
    { name: 'texel centres of all three fields, weights (1, 0.6, 0.25), sea.weights (0.2, 0.9, 0.1)', input: CASCADES_OTHER, points: centrePoints, exact: true, weights: [1, 0.6, 0.25], seaWeights: [0.2, 0.9, 0.1] },
    { name: 'between texels, default options, weights (1, 1, 1)', input: CASCADES_DEFAULT, points: () => probePoints(2), exact: false, weights: [1, 1, 1], seaWeights: [1, 1, 0] },
    { name: 'between texels, default options, weights (1, 0.6, 0.25)', input: CASCADES_DEFAULT, points: () => probePoints(3), exact: false, weights: [1, 0.6, 0.25], seaWeights: [0.5, 1, 0.25] },
  ];
  for (const { name, input, points: makePoints, exact, weights, seaWeights } of sampleCases) {
    mathTest(`position, normal and Jacobian of fftOceanCascadesSample equal the reference at 64 points: ${name}`, async (g) => {
      const sea = await createFftOceanCascades(g, input);
      const scale = { ...SCALE, weights: seaWeights };
      const probe = cascadesProbe(g, sea, scale);
      try {
        const fields = await cascadeFields(g, sea, encodeTime);
        const values = seaOf(sea, scale);
        const points = makePoints();
        const got = {
          position: await probe.run(CASCADE_PROBE_MODES.position, weights, points),
          normal: await probe.run(CASCADE_PROBE_MODES.normal, weights, points),
          foam: await probe.run(CASCADE_PROBE_MODES.foam, weights, points),
        };
        const filterBound = fields.reduce((sum, field, i) => sum + weights[i]! * peakScaledOf(field, SCALE), 0) * FILTER_TOLERANCE;
        const positionBound = exact ? EXACT_POSITION_TOLERANCE : POSITION_TOLERANCE + filterBound;
        let worstPosition = 0;
        let worstNormal = 0;
        let worstFoam = 0;
        let height = 0;
        const foamRange: [number, number] = [Infinity, -Infinity];
        let tiltRange = 0;
        points.forEach(([x, z], i) => {
          const want = cascadesSample(fields, values, weights, [x, z]);
          for (let c = 0; c < 3; c++) {
            worstPosition = Math.max(worstPosition, Math.abs(got.position[i]![c]! - want.position[c]!));
            worstNormal = Math.max(worstNormal, Math.abs(got.normal[i]![c]! - want.normal[c]!));
          }
          worstFoam = Math.max(worstFoam, Math.abs(got.foam[i]![0] - want.foam));
          height = Math.max(height, Math.abs(want.position[1]));
          foamRange[0] = Math.min(foamRange[0], want.foam);
          foamRange[1] = Math.max(foamRange[1], want.foam);
          tiltRange = Math.max(tiltRange, Math.hypot(want.normal[0], want.normal[2]));
        });
        const normalBound = exact ? EXACT_DERIVATIVE_TOLERANCE : NORMAL_TOLERANCE;
        const foamBound = exact ? EXACT_DERIVATIVE_TOLERANCE : FOAM_FILTER_TOLERANCE;
        console.info(
          `fft-ocean cascades sample, ${name}: position ${worstPosition.toExponential(2)} (bound ${positionBound.toExponential(2)}), normal ${worstNormal.toExponential(2)} (${normalBound}), foam ${worstFoam.toExponential(2)} (${foamBound}); height up to ${height.toFixed(2)}, foam in [${foamRange[0].toFixed(2)}, ${foamRange[1].toFixed(2)}], tilt up to ${tiltRange.toFixed(2)}`,
        );
        // Not trivial: the sea is high, tilted, and the horizontal map folds somewhere.
        expect(height).toBeGreaterThan(0.5);
        expect(tiltRange).toBeGreaterThan(0.05);
        expect(foamRange[1] - foamRange[0]).toBeGreaterThan(0.15);
        expect(worstPosition).toBeLessThanOrEqual(positionBound);
        expect(worstNormal).toBeLessThan(normalBound);
        expect(worstFoam).toBeLessThan(foamBound);
      } finally {
        probe.dispose();
        sea.dispose();
      }
    });
  }

  mathTest('fftOceanCascadesDisplacement adds the three scaled displacements with sea.weights, each field at p / patchSizes[i]', async (g) => {
    for (const [input, makePoints, exact] of [
      [CASCADES_OTHER, centrePoints, true],
      [CASCADES_DEFAULT, () => probePoints(4), false],
    ] as const) {
      const sea = await createFftOceanCascades(g, input);
      // Three different weights, none 1: a field whose weight is ignored must show.
      const scale = { ...SCALE, weights: [0.5, 0.7, 0.25] as [number, number, number] };
      const probe = cascadesProbe(g, sea, scale);
      try {
        const fields = await cascadeFields(g, sea, encodeTime);
        const values = seaOf(sea, scale);
        const points = makePoints();
        // The argument weights of the probe are not what a displacement uses.
        const got = await probe.run(CASCADE_PROBE_MODES.displacement, [1, 1, 1], points);
        const want = points.map(([x, z]) => cascadesDisplacement(fields, values, [x, z]));
        const worst = worstDifference(got, want);
        const filterBound = fields.reduce((sum, field, i) => sum + scale.weights[i]! * peakScaledOf(field, SCALE), 0) * FILTER_TOLERANCE;
        const bound = exact ? EXACT_POSITION_TOLERANCE : POSITION_TOLERANCE + filterBound;
        console.info(`fft-ocean cascades displacement (${input.patchSizes.join(', ')}): worst ${worst.toExponential(2)} (bound ${bound.toExponential(2)})`);
        expect(Math.max(...want.map((v) => Math.abs(v[1])))).toBeGreaterThan(0.5);
        expect(worst).toBeLessThanOrEqual(bound);
      } finally {
        probe.dispose();
        sea.dispose();
      }
    }
  });

  mathTest('fftOceanCascadesFadeRange is 1 - smoothstep(start, end, footprint / texel) per cascade, and fftOceanCascadesFade is the range 4 to 32', async (g) => {
    const sea = await createFftOceanCascades(g, CASCADES_DEFAULT);
    const probe = cascadesProbe(g, sea, { ...SCALE, weights: [1, 1, 0] });
    try {
      await cascadeFields(g, sea, encodeTime);
      // Worked values, patch sizes 265, 43 and 7 m: the texel of field 2 is 7 / 256 = 0.02734375 m (exact in f32).
      const texel = 7 / 256;
      // The probe takes 64 points: the rest repeats the last one.
      const padded = (list: [number, number, number][]) => Array.from({ length: PROBE_COUNT }, (_, i) => list[Math.min(i, list.length - 1)]!);
      const worked = padded([1, 2, 7, 12, 20].map((texels): [number, number, number] => [0, 0, texel * texels]));
      const range = await probe.run(CASCADE_PROBE_MODES.fadeRange, [2, 12, 0], worked);
      // 1 up to 2 texels, smoothstep(2, 12, 7) = 0.5 at the middle, 0 from 12.
      [1, 1, 0.5, 0, 0].forEach((want, i) => expect(range[i]![2]).toBeCloseTo(want, 6));
      // The same footprints in texels of field 1 (43 / 256 m): 7 texels is the middle again, field 2 is 6.2 times as many.
      const field1 = await probe.run(CASCADE_PROBE_MODES.fadeRange, [2, 12, 0], padded([[0, 0, (43 / 256) * 7]]));
      expect(field1[0]![1]).toBeCloseTo(0.5, 6);
      expect(field1[0]![2]).toBe(0);
      // Field 0, the default range: the middle of 4 to 32 is 18 texels of 265 / 256 m, where fields 1 and 2 are gone.
      const fade = await probe.run(CASCADE_PROBE_MODES.fade, [1, 1, 1], padded([[0, 0, (265 / 256) * 18]]));
      expect(fade[0]![0]).toBeCloseTo(0.5, 6);
      expect(fade[0]![1]).toBe(0);
      expect(fade[0]![2]).toBe(0);
      // Footprints from 1 mm to 40 m, evenly in the logarithm, against the CPU twin for three ranges.
      const points = Array.from({ length: PROBE_COUNT }, (_, i): [number, number, number] => [0, 0, Math.fround(10 ** (-3 + (i / (PROBE_COUNT - 1)) * (Math.log10(40) + 3)))]);
      for (const [start, end] of [[1, 3], [2, 12], [8, 64]] as const) {
        const got = await probe.run(CASCADE_PROBE_MODES.fadeRange, [start, end, 0], points);
        const want = points.map(([, , footprint]) => cascadesFadeRange(sea.patchSizes, footprint, start, end));
        const worst = worstDifference(got, want);
        console.info(`fft-ocean cascades fade range ${start} to ${end}: worst ${worst.toExponential(2)}`);
        expect(want.flat().filter((v) => v > 0.01 && v < 0.99).length).toBeGreaterThan(10);
        expect(worst).toBeLessThan(1e-5);
      }
    } finally {
      probe.dispose();
      sea.dispose();
    }
  });

  mathTest('fftOceanCascadesFade is the range 4 to 32 per cascade', async (g) => {
    const sea = await createFftOceanCascades(g, CASCADES_DEFAULT);
    const probe = cascadesProbe(g, sea, { ...SCALE, weights: [1, 1, 0] });
    try {
      await cascadeFields(g, sea, encodeTime);
      // Footprints from 1 mm to 5 m, evenly in the logarithm.
      const points = Array.from({ length: PROBE_COUNT }, (_, i): [number, number, number] => [0, 0, Math.fround(10 ** (-3 + (i / (PROBE_COUNT - 1)) * (Math.log10(5) + 3)))]);
      const got = await probe.run(CASCADE_PROBE_MODES.fade, [1, 1, 1], points);
      const want = points.map(([, , footprint]) => cascadesFade(sea.patchSizes, footprint));
      const worst = worstDifference(got, want);
      const between = want.flat().filter((v) => v > 0.01 && v < 0.99).length;
      console.info(`fft-ocean cascades fade: worst ${worst.toExponential(2)}; ${between} of ${PROBE_COUNT * 3} values strictly between 0 and 1`);
      expect(between).toBeGreaterThan(10);
      expect(want[0]![0]).toBe(1);
      expect(want[PROBE_COUNT - 1]![2]).toBe(0);
      expect(worst).toBeLessThan(1e-5);
    } finally {
      probe.dispose();
      sea.dispose();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Slope variance (contract `specular-aa` sections 3 and 5)
// ---------------------------------------------------------------------------------------------

describe('fftOceanCascadesLostVariance against its CPU twin', () => {
  // 100 inputs: the worked values of the contract, the limits, then pseudo-random ones.
  const fixed: [[number, number, number], [number, number, number]][] = [
    [[0.004, 0.006, 0.0065], [1, 0.5, 0]],
    [[0.004, 0.006, 0.0065], [1.5, 0.5, 0]],
    [[0.004, 0.006, 0.0065], [-2, 1, 1]],
    [[0.004, 0.006, 0.0065], [1, 1, 1]],
    [[0.004, 0.006, 0.0065], [0, 0, 0]],
    [[0.004, 0.006, 0.0065], [0.5, 0.5, 0.5]],
    [[0, 0, 0], [0.3, 0.3, 0.3]],
    [[0.011885, 0.005772, 0.006377], [1, 0.25, 0.01]],
  ];
  const pairs = [...fixed];
  for (let i = 0; pairs.length < 100; i++) {
    const draw = (salt: number) => random(i, salt, 900);
    pairs.push([
      [0.02 * draw(0), 0.02 * draw(1), 0.02 * draw(2)],
      [-0.5 + 2 * draw(3), -0.5 + 2 * draw(4), -0.5 + 2 * draw(5)],
    ]);
  }

  mathTest('equals the CPU twin at 100 inputs: 1e-5 relative and 2e-7 of the summed variance', async (g) => {
    const output = target(g, { size: [100, 1], format: 'rgba32float' });
    const probe = effect(g, lostVarianceProbeShader, { label: 'fft-ocean-lost-variance-probe' });
    try {
      probe.set({
        batch: {
          variance: pairs.map(([variance]) => [...variance, 0]),
          weights: pairs.map(([, weights]) => [...weights, 0]),
        },
      });
      frame(g, (current) => current.pass(output, probe));
      const texels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      let worst = 0;
      let worstAbsolute = 0;
      let largest = 0;
      pairs.forEach(([variance, weights], i) => {
        const v = variance.map(Math.fround) as [number, number, number];
        const w = weights.map(Math.fround) as [number, number, number];
        const wanted = fftOceanCascadesLostVarianceCpu(v, w);
        const actual = texels[i * 4]!;
        // 1 - w^2 loses digits for w near 1; the error is bounded by 2e-7 of what the fields hold in all.
        const bound = 1e-5 * wanted + 2e-7 * (v[0] + v[1] + v[2]);
        expect(Math.abs(actual - wanted), `${v} ${w}: gpu ${actual} against ${wanted}`).toBeLessThanOrEqual(bound);
        worstAbsolute = Math.max(worstAbsolute, Math.abs(actual - wanted));
        if (wanted > 0) worst = Math.max(worst, Math.abs(actual - wanted) / wanted);
        largest = Math.max(largest, wanted);
        expect(actual).toBeGreaterThanOrEqual(0);
      });
      console.info(`fft-ocean lost variance: worst |gpu - cpu| ${worstAbsolute.toExponential(2)}, worst relative ${worst.toExponential(2)} over ${pairs.length} inputs, largest ${largest.toFixed(5)}`);
      expect(largest).toBeGreaterThan(0.01);
      // The worked values of the contract, from the shader.
      expect(texels[0]).toBeCloseTo(0.011, 7);
      expect(texels[4]).toBeCloseTo(0.011, 7);
      expect(texels[8]).toBeCloseTo(0.004, 7);
      expect(texels[12]).toBe(0);
    } finally {
      probe.dispose();
    }
  });
});

describe('the slope variance of a field against the field the GPU draws', () => {
  const TIMES = [0.5, 3.1, 7.7, 12.3, 20.9, 33.4, 51.2, 75.8];
  const HEIGHT = 34;

  mathTest(`the mean squared central-difference slope of each default cascade, over ${TIMES.length} times, is the spectrum's sum with sin^2 within 1%`, async (g) => {
    const sea = await createFftOceanCascades(g, CASCADES_DEFAULT);
    try {
      const plan = cascadePlan(CASCADES_DEFAULT);
      const formula = fftOceanCascadesSlopeVariance(sea, { height: HEIGHT });
      const measured = [0, 0, 0];
      const withSine = [0, 0, 0];
      const unattenuated = [0, 0, 0];
      for (const time of TIMES) {
        const fields = await cascadeFields(g, sea, time);
        plan.forEach((options, i) => {
          const d = options.patchSize / N;
          const field = fields[i]!;
          // Central differences along x and along z of the scaled height, wrapped: the field repeats.
          let sum = 0;
          for (let z = 0; z < N; z++) {
            for (let x = 0; x < N; x++) {
              const east = field[(z * N + ((x + 1) % N)) * 4 + 1]!;
              const west = field[(z * N + ((x + N - 1) % N)) * 4 + 1]!;
              const south = field[(((z + 1) % N) * N + x) * 4 + 1]!;
              const north = field[(((z + N - 1) % N) * N + x) * 4 + 1]!;
              const slopeX = (HEIGHT * (east - west)) / (2 * d);
              const slopeZ = (HEIGHT * (south - north)) / (2 * d);
              sum += (slopeX * slopeX + slopeZ * slopeZ) / 2;
            }
          }
          measured[i]! += sum / (N * N) / TIMES.length;
          // The same from the reference spectrum of the same seed and time: `i k_a h` becomes `i sin(k_a d) / d h` for a central difference.
          const { re, im } = referenceSpectrum(options, time);
          let sine = 0;
          let exact = 0;
          for (let b = 0; b < N; b++) {
            for (let a = 0; a < N; a++) {
              const [kx, kz] = waveVector(a, b, options.patchSize);
              const h2 = re[1][b * N + a]! ** 2 + im[1][b * N + a]! ** 2;
              sine += (0.5 * (Math.sin(kx * d) ** 2 + Math.sin(kz * d) ** 2) * h2) / (d * d);
              exact += 0.5 * (kx * kx + kz * kz) * h2;
            }
          }
          withSine[i]! += (HEIGHT * HEIGHT * sine) / N ** 4 / TIMES.length;
          unattenuated[i]! += (HEIGHT * HEIGHT * exact) / N ** 4 / TIMES.length;
        });
      }
      plan.forEach((options, i) => {
        const error = measured[i]! / withSine[i]! - 1;
        console.info(
          `fft-ocean slope variance, cascade ${i} (${options.patchSize} m, ${TIMES.length} times): drawn field ${measured[i]!.toExponential(4)}, spectrum with sin^2 ${withSine[i]!.toExponential(4)} (${(error * 100).toFixed(3)} %), unattenuated ${unattenuated[i]!.toExponential(4)}, expectation fftOceanSlopeVariance ${formula[i]!.toExponential(4)}`,
        );
        expect(Math.abs(error), `cascade ${i}`).toBeLessThan(0.01);
        // The central difference sees less than the exact derivative, and the exact derivative is what the function promises.
        expect(withSine[i]!).toBeLessThan(unattenuated[i]!);
      });
    } finally {
      sea.dispose();
    }
  }, 120_000);
});
