/**
 * Maths tests of `ocean-foam` on the native adapter. Every expected value comes from `reference.ts`
 * (written from `contract.md` only, not from the WGSL) on the texel values read back from the
 * textures the test uploaded. `sample-probe.wgsl` runs the exported WGSL functions one by one.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, sampler, target, texture } from 'vgpu/node';
import type { Target, Texture } from 'vgpu';

import { createFftOcean } from '../fft-ocean/fft-ocean';
import { createOceanFoam, type OceanFoam, type OceanFoamOptions } from './ocean-foam';
import {
  accumulateStep,
  coverageMap,
  coverageOf,
  crossedSineField,
  fadeOf,
  flatField,
  foamTexelPosition,
  jacobianAt,
  jacobianMap,
  mean,
  packOf,
  sampleChannel,
  sineField,
  unpackOf,
  type Field,
  type FoamParameters,
  type Scale,
} from './reference';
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
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout = 60_000): void {
  mathTests++;
  it(
    name,
    async (context) => {
      if (!gpu) {
        context.skip(
          `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} maths tests of this file (instant coverage vs CPU reference, fade, max, seam, reset, other sizes, probes, real ocean) were skipped, not run`,
        );
      }
      await body(gpu!);
    },
    timeout,
  );
}

// --- Tolerances ---
// J: the contract's 1e-3 when the foam texel is a displacement texel (the four samples are exact
// texels) and 1e-2 otherwise (the GPU's bilinear weights are coarse). A coverage is J divided by
// the softness, so the coverage tolerance follows; 2e-5 covers the half-float store of `g`
// (up to one unit in the last place of a number below 1/2048: 4.8e-7 per step, a few steps).
const J_EXACT = 1e-3;
const J_FILTERED = 1e-2;
const STORE = 2e-5;
const coverageTolerance = (jTolerance: number, softness: number): number => jTolerance / softness + STORE;

const SCALE: Scale = [-14, 34, -9];
const DEFAULTS = { threshold: 0.9, softness: 0.325, lifetime: 4 } as const;
/** Gain of the crossed field where positions are filtered: slopes a real sea has, so the bilinear error is not the whole margin. */
const GENTLE = 0.7;

// --- Half floats and uploads ---

const halfScratch = new Float32Array(1);
const halfBits = new Uint32Array(halfScratch.buffer);

/** float32 to IEEE half bits, round to nearest even. Subnormal halves flush to zero; overflow gives infinity. */
function toHalf(value: number): number {
  halfScratch[0] = value;
  const bits = halfBits[0]!;
  const sign = (bits >>> 16) & 0x8000;
  const exponent = ((bits >>> 23) & 0xff) - 127 + 15;
  const mantissa = bits & 0x7fffff;
  if (exponent >= 31) return sign | 0x7c00;
  if (exponent <= 0) return sign;
  let rounded = (exponent << 10) | (mantissa >>> 13);
  const remainder = mantissa & 0x1fff;
  if (remainder > 0x1000 || (remainder === 0x1000 && (rounded & 1) === 1)) rounded++;
  return sign | rounded;
}

interface Uploaded {
  readonly texture: Texture;
  /** The texel values as the texture holds them (half floats, read back): what the reference reads. */
  readonly field: Field;
}

/** Uploads an rgba field as an rgba16float texture and reads it back. */
async function upload(g: NodeGpu, field: Field, label: string): Promise<Uploaded> {
  const width = field.width;
  const data = new Uint16Array(width * width * 4);
  for (let i = 0; i < data.length; i++) data[i] = toHalf(field.data[i]!);
  const uploaded = texture(g, {
    kind: '2d',
    size: [width, width],
    format: 'rgba16float',
    usage: ['texture_binding', 'copy_dst', 'copy_src'],
    label,
  });
  g.gpu.queue.writeTexture({ texture: uploaded.gpu }, data, { bytesPerRow: width * 8, rowsPerImage: width }, { width, height: width });
  const values = await uploaded.readFloats({ mipLevel: 0, region: 'all' });
  expect(values).toHaveLength(width * width * 4);
  return { texture: uploaded, field: { data: values, width, stride: 4 } };
}

/** Foam of the map as `r + g` for every texel, row-major. */
async function readFoam(foam: { texture: Target; size: number }): Promise<Float64Array> {
  const values = await foam.texture.color.readFloats({ mipLevel: 0, region: 'all' });
  const texels = foam.size * foam.size;
  const stride = values.length / texels;
  expect(stride === 2 || stride === 4, `rg16float read back as ${values.length} floats for ${texels} texels`).toBe(true);
  const out = new Float64Array(texels);
  for (let i = 0; i < texels; i++) out[i] = unpackOf(values[i * stride]!, values[i * stride + 1]!);
  return out;
}

const step = (g: NodeGpu, foam: OceanFoam, deltaSeconds: number): void => {
  frame(g, (current) => foam.encode(current, deltaSeconds));
};

function maxDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  expect(a.length).toBe(b.length);
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
  return worst;
}

const firstDifference = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  if (a.length !== b.length) return 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return -1;
};

interface Track {
  readonly foam: OceanFoam;
  readonly parameters: FoamParameters;
}

/** Creates the item on `displacement` with `scale` and the given options, and the parameters the reference needs. */
async function createFoam(
  g: NodeGpu,
  displacement: Target | Texture,
  options: Partial<OceanFoamOptions> & { patchSize?: number } = {},
): Promise<Track> {
  const patchSize = options.patchSize ?? 256;
  const scale = (options.scale ?? SCALE) as Scale;
  const foam = await createOceanFoam(g, { displacement, patchSize, scale, ...options });
  return {
    foam,
    parameters: {
      patchSize,
      scale,
      threshold: options.threshold ?? DEFAULTS.threshold,
      softness: options.softness ?? DEFAULTS.softness,
      lifetime: options.lifetime ?? DEFAULTS.lifetime,
    },
  };
}

const crossed = (g: NodeGpu) => upload(g, crossedSineField(256), 'ocean-foam-test-crossed');
const worked = (g: NodeGpu) =>
  upload(g, sineField({ width: 256, patchSize: 256, waves: 8, slope: 0.8, scaleComponent: -14 }), 'ocean-foam-test-worked');
/** A field that folds over a wide area: J = 1 + 2 cos(k x) goes down to -1, so c = 1 on a large part of the map. */
const folding = (g: NodeGpu) =>
  upload(g, sineField({ width: 256, patchSize: 256, waves: 8, slope: 2, scaleComponent: -14 }), 'ocean-foam-test-folding');
const flat = (g: NodeGpu, width = 256) => upload(g, flatField(width), 'ocean-foam-test-flat');

describe('the instant coverage after one encode with deltaSeconds 0', () => {
  mathTest('the worked values of the contract: texel 15 has coverage 0.8955 and texel 0 has none, on the whole map as the reference says', async (g) => {
    const input = await worked(g);
    const { foam, parameters } = await createFoam(g, input.texture, { scale: [-14, 34, -14], threshold: 0.5 });
    try {
      step(g, foam, 0);
      const map = await readFoam(foam);
      const want = coverageMap(input.field, parameters, 256);
      const error = maxDifference(map, want);
      console.info(`ocean-foam worked sine: max |map - reference| ${error.toExponential(2)}; texel 15 ${map[9 * 256 + 15]!.toFixed(6)} (hand value 0.895514), texel 0 ${map[9 * 256]!}`);
      expect(error).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      // The hand values, with room for the half-float rounding of the uploaded texels.
      expect(Math.abs(want[9 * 256 + 15]! - 0.895514)).toBeLessThan(5e-3);
      expect(Math.abs(map[9 * 256 + 15]! - 0.895514)).toBeLessThan(1e-2);
      expect(map[9 * 256]).toBe(0);
      expect(Math.max(...map)).toBeLessThan(0.91); // never reaches 1 on this field
    } finally {
      foam.dispose();
    }
  });

  const parameterSets = [
    { name: 'defaults', options: {} },
    { name: 'threshold 0.9, softness 0.5', options: { threshold: 0.9, softness: 0.5 } },
    { name: 'threshold 0.3, softness 0.1', options: { threshold: 0.3, softness: 0.1 } },
    { name: 'threshold 1.1, softness 0.8', options: { threshold: 1.1, softness: 0.8 } },
  ];
  for (const { name, options } of parameterSets) {
    mathTest(`two crossed sines (cross terms not zero), scale [-14, 34, -9], ${name}: the map is the reference's coverage`, async (g) => {
      const input = await crossed(g);
      const { foam, parameters } = await createFoam(g, input.texture, options);
      try {
        step(g, foam, 0);
        const map = await readFoam(foam);
        const want = coverageMap(input.field, parameters, 256);
        const error = maxDifference(map, want);
        const tolerance = coverageTolerance(J_EXACT, parameters.softness);
        const partial = want.filter((v) => v > 0.02 && v < 0.98).length / want.length;
        console.info(
          `ocean-foam crossed (${name}): max |map - reference| ${error.toExponential(2)} (tolerance ${tolerance.toExponential(2)}), mean ${mean(map).toFixed(4)} vs ${mean(want).toFixed(4)}, partial coverage on ${(100 * partial).toFixed(1)}%`,
        );
        expect(mean(want)).toBeGreaterThan(0.02); // not trivially empty
        expect(error).toBeLessThan(tolerance);
        expect(Math.abs(mean(map) - mean(want))).toBeLessThan(tolerance / 4);
      } finally {
        foam.dispose();
      }
    });
  }

  mathTest('set({ scale }) changes the result at the next encode: with the sign of the horizontal scale dropped, foam is where the reference puts it', async (g) => {
    const input = await worked(g);
    const { foam, parameters } = await createFoam(g, input.texture, { scale: [-14, 34, -14] });
    try {
      step(g, foam, 0);
      const right = await readFoam(foam);
      foam.set({ scale: [14, 34, 14] });
      foam.reset();
      step(g, foam, 0);
      const wrong = await readFoam(foam);
      const want = coverageMap(input.field, { ...parameters, scale: [14, 34, 14] }, 256);
      expect(maxDifference(wrong, want)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      // The two swap: foam at texel 0 and none at texel 15 (the troughs, not the crests).
      expect(right[9 * 256 + 15]).toBeGreaterThan(0.8);
      expect(right[9 * 256]).toBe(0);
      expect(wrong[9 * 256 + 15]).toBe(0);
      expect(wrong[9 * 256]).toBeGreaterThan(0.8);
    } finally {
      foam.dispose();
    }
  });

  mathTest('the map repeats: texel 0 and texel size - 1 are neighbours, in x and in z', async (g) => {
    // Crests of compression exactly at the seams x = 0 and z = 0 (the phase is pi), so the fold is
    // split between texel 255 and texel 0, and the field is symmetric about the seam.
    const x = sineField({ width: 256, patchSize: 256, waves: 4, slope: 0.8, scaleComponent: SCALE[0], phase: Math.PI, axis: 'x' });
    const z = sineField({ width: 256, patchSize: 256, waves: 4, slope: 0.8, scaleComponent: SCALE[2], phase: Math.PI, axis: 'z' });
    const data = new Float64Array(x.data.length);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = x.data[i]!;
      data[i + 2] = z.data[i + 2]!;
      data[i + 3] = 1;
    }
    const input = await upload(g, { data, width: 256, stride: 4 }, 'ocean-foam-test-seam');
    const { foam, parameters } = await createFoam(g, input.texture);
    try {
      step(g, foam, 0);
      const map = await readFoam(foam);
      const want = coverageMap(input.field, parameters, 256);
      const at = (m: Float64Array, i: number, j: number) => m[j * 256 + i]!;
      const corners = [
        [0, 0],
        [255, 0],
        [0, 255],
        [255, 255],
      ] as const;
      const values = corners.map(([i, j]) => at(map, i, j));
      console.info(`ocean-foam seam: corner texels ${values.map((v) => v.toFixed(4)).join(', ')}; reference ${corners.map(([i, j]) => at(want, i, j).toFixed(4)).join(', ')}`);
      expect(maxDifference(map, want)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      for (const value of values) {
        expect(value).toBeGreaterThan(0.9);
        expect(Math.abs(value - values[0]!)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      }
      // And along the seam in x only (z = 128): the same symmetry.
      expect(Math.abs(at(map, 0, 128) - at(map, 255, 128))).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      expect(Math.abs(at(map, 128, 0) - at(map, 128, 255))).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
    } finally {
      foam.dispose();
    }
  });

  mathTest('texture is the map the last encode wrote and alternates between two textures; before the first encode it is 0', async (g) => {
    const input = await crossed(g);
    const { foam, parameters } = await createFoam(g, input.texture);
    try {
      const initial = await readFoam(foam);
      expect(Math.max(...initial.map(Math.abs))).toBe(0);
      const want = coverageMap(input.field, parameters, 256);
      step(g, foam, 0);
      const first = foam.texture.color;
      expect(maxDifference(await readFoam(foam), want)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      step(g, foam, 0);
      const second = foam.texture.color;
      expect(second).not.toBe(first);
      expect(maxDifference(await readFoam(foam), want)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      step(g, foam, 0);
      expect(foam.texture.color).toBe(first);
    } finally {
      foam.dispose();
    }
  });
});

describe('displacement textures of another size', () => {
  const cases = [
    { name: 'a 128 texel displacement of a 200 m patch, 256 texel map', displacement: 128, patchSize: 200, size: 256 },
    { name: 'a 256 texel displacement of a 265 m patch, 64 texel map', displacement: 256, patchSize: 265, size: 64 },
    { name: 'a 64 texel displacement, 128 texel map (d = patchSize / 64)', displacement: 64, patchSize: 120, size: 128 },
  ];
  for (const { name, displacement, patchSize, size } of cases) {
    mathTest(`${name}: the map is the reference's coverage within the filtered tolerance`, async (g) => {
      const input = await upload(g, crossedSineField(displacement, GENTLE), 'ocean-foam-test-other-size');
      const { foam, parameters } = await createFoam(g, input.texture, { patchSize, size });
      try {
        step(g, foam, 0);
        const map = await readFoam(foam);
        const want = coverageMap(input.field, parameters, size);
        const error = maxDifference(map, want);
        console.info(`ocean-foam ${name}: max |map - reference| ${error.toExponential(2)}, mean ${mean(map).toFixed(4)} vs ${mean(want).toFixed(4)}`);
        expect(mean(want)).toBeGreaterThan(0.02);
        expect(error).toBeLessThan(coverageTolerance(J_FILTERED, 0.325));
      } finally {
        foam.dispose();
      }
    });
  }

  mathTest('set({ displacement }) with a texture of another size: d is taken from the new width at the next encode', async (g) => {
    const big = await crossed(g);
    const small = await upload(g, crossedSineField(128, GENTLE), 'ocean-foam-test-small');
    const { foam, parameters } = await createFoam(g, big.texture, { patchSize: 200 });
    try {
      step(g, foam, 0);
      expect(maxDifference(await readFoam(foam), coverageMap(big.field, parameters, 256))).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      foam.set({ displacement: small.texture });
      foam.reset();
      step(g, foam, 0);
      const want = coverageMap(small.field, parameters, 256);
      expect(mean(want)).toBeGreaterThan(0.02);
      expect(maxDifference(await readFoam(foam), want)).toBeLessThan(coverageTolerance(J_FILTERED, 0.325));
    } finally {
      foam.dispose();
    }
  });
});

describe('the fade', () => {
  /** Texels where the first step's coverage is 1 with a margin larger than the tolerance on J. */
  const fullTexels = (field: Field, parameters: FoamParameters): number[] => {
    const jacobian = jacobianMap(field, parameters, 256);
    const margin = J_EXACT * 4;
    const out: number[] = [];
    for (let i = 0; i < jacobian.length; i++) if (jacobian[i]! <= parameters.threshold - parameters.softness - margin) out.push(i);
    return out;
  };

  mathTest('from foam 1, sixty steps of 1/60 s with no new coverage give exp(-0.25) = 0.7788 (lifetime 4)', async (g) => {
    const fold = await folding(g);
    const quiet = await flat(g);
    const { foam, parameters } = await createFoam(g, fold.texture);
    try {
      const full = fullTexels(fold.field, parameters);
      expect(full.length).toBeGreaterThan(5000);
      step(g, foam, 0);
      foam.set({ displacement: quiet.texture });
      for (let i = 0; i < 60; i++) step(g, foam, 1 / 60);
      const map = await readFoam(foam);
      const values = full.map((index) => map[index]!);
      const worst = Math.max(...values.map((v) => Math.abs(v - Math.exp(-0.25))));
      console.info(`ocean-foam fade, 60 steps: ${mean(values).toFixed(5)} (want ${Math.exp(-0.25).toFixed(5)}), worst ${worst.toExponential(2)}`);
      expect(worst).toBeLessThan(2e-3);
      // Texels without any foam stay at 0.
      let stray = 0;
      const coverage = coverageMap(fold.field, parameters, 256);
      for (let i = 0; i < map.length; i++) if (coverage[i] === 0) stray = Math.max(stray, map[i]!);
      expect(stray).toBe(0);
    } finally {
      foam.dispose();
    }
  });

  const rates = [
    { steps: 600, delta: 1 / 60, lifetime: 4 },
    { steps: 6000, delta: 1 / 240, lifetime: 10 },
  ];
  for (const { steps, delta, lifetime } of rates) {
    mathTest(`the fade keeps its rate at any frame rate: ${steps} steps of 1/${Math.round(1 / delta)} s with lifetime ${lifetime} give exp(-2.5) = 0.08208 within 0.5%`, async (g) => {
      const fold = await folding(g);
      const quiet = await flat(g);
      const { foam, parameters } = await createFoam(g, fold.texture, { lifetime });
      try {
        const full = fullTexels(fold.field, parameters);
        step(g, foam, 0);
        foam.set({ displacement: quiet.texture });
        for (let i = 0; i < steps; i++) step(g, foam, delta);
        const map = await readFoam(foam);
        const values = full.map((index) => map[index]!);
        const want = Math.exp(-(steps * delta) / lifetime);
        const worst = Math.max(...values.map((v) => Math.abs(v / want - 1)));
        console.info(`ocean-foam fade rate, ${steps} steps of ${delta.toFixed(5)} s, lifetime ${lifetime}: mean ${mean(values).toFixed(5)}, want ${want.toFixed(5)}, mean error ${((mean(values) / want - 1) * 100).toFixed(3)}%, worst ${(worst * 100).toFixed(3)}%`);
        expect(want).toBeCloseTo(0.08208, 4);
        expect(Math.abs(mean(values) / want - 1)).toBeLessThan(0.005);
        expect(worst).toBeLessThan(0.005);
      } finally {
        foam.dispose();
      }
    }, 240_000);
  }

  mathTest('set({ lifetime }) applies from the next encode: the fade after one lifetime of 2 s is 1 / e', async (g) => {
    const fold = await folding(g);
    const quiet = await flat(g);
    const { foam, parameters } = await createFoam(g, fold.texture, { lifetime: 50 });
    try {
      const full = fullTexels(fold.field, parameters);
      step(g, foam, 0);
      foam.set({ displacement: quiet.texture, lifetime: 2 });
      step(g, foam, 2);
      const map = await readFoam(foam);
      const worst = Math.max(...full.map((index) => Math.abs(map[index]! - Math.exp(-1))));
      expect(worst).toBeLessThan(1e-3);
    } finally {
      foam.dispose();
    }
  });

  mathTest('max keeps old foam where the new coverage is lower, and takes the new where it is higher (dt 0 and dt > 0)', async (g) => {
    // Two fields: the second is the first moved by half a wave, so their folds are in different places.
    const a = await upload(g, sineField({ width: 256, patchSize: 256, waves: 8, slope: 1.1, scaleComponent: SCALE[0] }), 'ocean-foam-test-max-a');
    const b = await upload(g, sineField({ width: 256, patchSize: 256, waves: 8, slope: 1.1, scaleComponent: SCALE[0], phase: Math.PI / 2 }), 'ocean-foam-test-max-b');
    const { foam, parameters } = await createFoam(g, a.texture);
    try {
      const sequence: { input: Uploaded; dt: number }[] = [
        { input: a, dt: 0 },
        { input: b, dt: 0 },
        { input: b, dt: 1.5 },
        { input: a, dt: 0.5 },
        { input: b, dt: 0 },
      ];
      let want: Float64Array | null = null;
      let checked = 0;
      for (const { input, dt } of sequence) {
        foam.set({ displacement: input.texture });
        step(g, foam, dt);
        want = accumulateStep(want, input.field, parameters, 256, dt);
        const map = await readFoam(foam);
        const error = maxDifference(map, want);
        console.info(`ocean-foam max step ${++checked} (dt ${dt}): max |map - reference| ${error.toExponential(2)}, mean ${mean(map).toFixed(4)}`);
        expect(error).toBeLessThan(coverageTolerance(J_EXACT, 0.325) * 2);
      }
    } finally {
      foam.dispose();
    }
  });

  mathTest('two encodes in one frame are two steps, each with its own deltaSeconds', async (g) => {
    const fold = await folding(g);
    const quiet = await flat(g);
    const { foam, parameters } = await createFoam(g, fold.texture);
    try {
      const full = fullTexels(fold.field, parameters);
      step(g, foam, 0);
      foam.set({ displacement: quiet.texture });
      frame(g, (current) => {
        foam.encode(current, 4);
        foam.encode(current, 2);
      });
      const map = await readFoam(foam);
      const worst = Math.max(...full.map((index) => Math.abs(map[index]! - Math.exp(-1.5))));
      console.info(`ocean-foam two encodes in a frame (dt 4 then 2): worst ${worst.toExponential(2)} from exp(-1.5)`);
      expect(worst).toBeLessThan(2e-3);
    } finally {
      foam.dispose();
    }
  });

  mathTest('two runs with the same displacement textures and the same deltaSeconds sequence produce the same map', async (g) => {
    const a = await crossed(g);
    const b = await folding(g);
    const sequence: { input: Uploaded; dt: number }[] = [
      { input: a, dt: 0 },
      { input: b, dt: 0.016 },
      { input: a, dt: 0.5 },
      { input: b, dt: 0 },
      { input: b, dt: 1.25 },
    ];
    const run = async (): Promise<Float64Array> => {
      const { foam } = await createFoam(g, a.texture);
      try {
        for (const { input, dt } of sequence) {
          foam.set({ displacement: input.texture });
          step(g, foam, dt);
        }
        return await readFoam(foam);
      } finally {
        foam.dispose();
      }
    };
    const first = await run();
    const second = await run();
    expect(Math.max(...first)).toBeGreaterThan(0.5);
    expect(firstDifference(first, second)).toBe(-1);
  });
});

describe('reset', () => {
  mathTest('reset encodes nothing: texture keeps the old map until the next encode, whose result is the coverage alone', async (g) => {
    const a = await crossed(g);
    const b = await upload(g, sineField({ width: 256, patchSize: 256, waves: 8, slope: 1.1, scaleComponent: SCALE[0], phase: Math.PI / 2 }), 'ocean-foam-test-reset-b');
    const quiet = await flat(g);
    const { foam, parameters } = await createFoam(g, a.texture);
    try {
      step(g, foam, 0);
      const before = await readFoam(foam);
      const coverageA = coverageMap(a.field, parameters, 256);
      expect(maxDifference(before, coverageA)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      expect(Math.max(...before)).toBeGreaterThan(0.5);

      foam.reset();
      expect(firstDifference(await readFoam(foam), before)).toBe(-1);

      // After the reset, one encode on a field without foam gives an empty map: nothing of A is left.
      foam.set({ displacement: quiet.texture });
      step(g, foam, 0);
      expect(Math.max(...(await readFoam(foam)))).toBe(0);

      // Reset once more, then a field with other foam: the result is its coverage, not max with A.
      foam.set({ displacement: a.texture });
      step(g, foam, 0); // A again
      foam.reset();
      foam.set({ displacement: b.texture });
      step(g, foam, 0.7);
      const coverageB = coverageMap(b.field, parameters, 256);
      const after = await readFoam(foam);
      expect(maxDifference(after, coverageB)).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
      // A had foam where B has none: without the reset this would show.
      let leftOver = 0;
      for (let i = 0; i < after.length; i++) if (coverageB[i] === 0) leftOver = Math.max(leftOver, after[i]!);
      expect(leftOver).toBe(0);

      // The encode after that continues from it as usual: max(c_A, c_B faded).
      foam.set({ displacement: a.texture });
      step(g, foam, 1);
      const continued = accumulateStep(coverageB, a.field, parameters, 256, 1);
      expect(maxDifference(await readFoam(foam), continued)).toBeLessThan(coverageTolerance(J_EXACT, 0.325) * 2);
    } finally {
      foam.dispose();
    }
  });

  mathTest('reset twice in a row, then two encodes in one frame: the first ignores the old map, the second continues from it (and without a reset the old foam survives both)', async (g) => {
    const fold = await folding(g);
    const quiet = await flat(g);
    const { foam, parameters } = await createFoam(g, fold.texture);
    try {
      step(g, foam, 0);
      foam.reset();
      foam.reset();
      foam.set({ displacement: quiet.texture });
      frame(g, (current) => {
        foam.encode(current, 0);
        foam.encode(current, 0);
      });
      expect(Math.max(...(await readFoam(foam)))).toBe(0);
      // Without a reset, the fold's foam survives the second encode.
      foam.set({ displacement: fold.texture });
      step(g, foam, 0);
      foam.set({ displacement: quiet.texture });
      frame(g, (current) => {
        foam.encode(current, 0);
        foam.encode(current, 0);
      });
      const kept = await readFoam(foam);
      expect(Math.max(...kept)).toBeGreaterThan(0.99);
      expect(maxDifference(kept, coverageMap(fold.field, parameters, 256))).toBeLessThan(coverageTolerance(J_EXACT, 0.325));
    } finally {
      foam.dispose();
    }
  });
});

describe('the exported WGSL functions, one by one, through sample-probe.wgsl', () => {
  const PROBES = 32;

  interface ProbeParameters {
    scale: Scale;
    patchSize: number;
    origin: [number, number];
    step: number;
    texelMetres: number;
    threshold: number;
    softness: number;
    lifetime: number;
    deltaSeconds: number;
    coverage: number;
    mode: number;
  }

  const defaults: ProbeParameters = {
    scale: SCALE,
    patchSize: 256,
    origin: [0, 0],
    step: 1,
    texelMetres: 1,
    threshold: 0.5,
    softness: 0.325,
    lifetime: 4,
    deltaSeconds: 0,
    coverage: 0,
    mode: 0,
  };

  async function runProbe(
    g: NodeGpu,
    inputs: { field: Texture; fieldSampler: GPUSampler; map: Target; mapSampler: GPUSampler },
    overrides: Partial<ProbeParameters>,
  ): Promise<Float32Array> {
    const output = target(g, { size: [PROBES, PROBES], format: 'rgba32float' });
    const probe = effect(g, probeShader, { label: 'ocean-foam-sample-probe' });
    try {
      probe.set({ ...inputs, probe: { ...defaults, ...overrides, _pad: 0 } });
      frame(g, (current) => current.pass(output, probe));
      return await output.color.readFloats({ mipLevel: 0, region: 'all' });
    } finally {
      probe.dispose();
    }
  }

  const repeatLinear = (g: NodeGpu) =>
    sampler(g, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });

  /** The foam map of a one-step run, as a bilinear field of foam values for the reference. */
  const mapField = (map: Float64Array, size: number): Field => ({ data: map, width: size, stride: 1 });

  const jacobianCases = [
    { name: 'at displacement texel centres (the four samples are exact texels)', width: 256, patchSize: 256, origin: 3.5, stride: 8, tolerance: J_EXACT, gain: 1 },
    { name: 'between displacement texels', width: 256, patchSize: 256, origin: 3.0, stride: 8.25, tolerance: J_FILTERED, gain: GENTLE },
    { name: 'a 128 texel displacement of a 200 m patch', width: 128, patchSize: 200, origin: 0.9, stride: 3.9, tolerance: J_FILTERED, gain: GENTLE },
  ];
  for (const { name, width, patchSize, origin, stride, tolerance, gain } of jacobianCases) {
    mathTest(`oceanFoamJacobian ${name}: within ${tolerance} of the reference, and oceanFoamCoverage of it`, async (g) => {
      const input = await upload(g, crossedSineField(width, gain), 'ocean-foam-probe-field');
      const { foam } = await createFoam(g, input.texture, { patchSize, size: 16 });
      try {
        step(g, foam, 0);
        const d = patchSize / width;
        const values = await runProbe(
          g,
          { field: input.texture, fieldSampler: repeatLinear(g), map: foam.texture, mapSampler: foam.sampler },
          { patchSize, texelMetres: d, origin: [origin * d, origin * d], step: stride * d },
        );
        let worst = 0;
        let worstCoverage = 0;
        let lowest = Infinity;
        let highest = -Infinity;
        for (let j = 0; j < PROBES; j++) {
          for (let i = 0; i < PROBES; i++) {
            const p: [number, number] = [(origin + i * stride) * d, (origin + j * stride) * d];
            const want = jacobianAt(input.field, SCALE, patchSize, p);
            const index = (j * PROBES + i) * 4;
            worst = Math.max(worst, Math.abs(values[index]! - want));
            worstCoverage = Math.max(worstCoverage, Math.abs(values[index + 1]! - coverageOf(values[index]!, 0.5, 0.325)));
            lowest = Math.min(lowest, want);
            highest = Math.max(highest, want);
          }
        }
        console.info(`oceanFoamJacobian ${name}: max |J - reference| ${worst.toExponential(2)} (tolerance ${tolerance}); J in [${lowest.toFixed(2)}, ${highest.toFixed(2)}]; coverage from the GPU's J ${worstCoverage.toExponential(2)}`);
        expect(highest - lowest).toBeGreaterThan(0.8); // not a flat field
        expect(worst).toBeLessThan(tolerance);
        expect(worstCoverage).toBeLessThan(2e-6);
      } finally {
        foam.dispose();
      }
    });
  }

  mathTest('oceanFoamCoverage, oceanFoamFade, oceanFoamPack and oceanFoamUnpack match the reference', async (g) => {
    const input = await flat(g);
    const { foam } = await createFoam(g, input.texture, { size: 16 });
    try {
      const inputs = { field: input.texture, fieldSampler: repeatLinear(g), map: foam.texture, mapSampler: foam.sampler };
      const near = (a: number, b: number, tolerance: number, what: string) => {
        if (Math.abs(a - b) > tolerance) throw new Error(`${what}: got ${a}, want ${b}`);
      };
      for (const { coverage, deltaSeconds, lifetime, threshold, softness } of [
        { coverage: 0, deltaSeconds: 1, lifetime: 4, threshold: 0.5, softness: 0.325 },
        { coverage: 0.3, deltaSeconds: 0, lifetime: 4, threshold: 0.9, softness: 0.5 },
        { coverage: 0.6, deltaSeconds: 2.5, lifetime: 10, threshold: 0.2, softness: 0.1 },
        { coverage: 0.05, deltaSeconds: 7, lifetime: 3, threshold: -0.4, softness: 1.5 },
      ]) {
        const packed = await runProbe(g, inputs, { mode: 1, coverage, deltaSeconds, lifetime, threshold, softness });
        const coverageValues = await runProbe(g, inputs, { mode: 2, threshold, softness });
        let ties = 0;
        for (let n = 0; n < PROBES * PROBES; n++) {
          const f = n / 1023;
          const [r, g2] = packOf(f);
          const index = n * 4;
          // Pack: r is a multiple of 1/1024 within 1/2048 of f (skipping f whose rounding is a coin toss in f32), g is the rest.
          const fraction = f * 1024 + 0.5 - Math.floor(f * 1024 + 0.5);
          if (fraction < 1e-4 || fraction > 1 - 1e-4) {
            ties++;
          } else {
            near(packed[index]!, r, 1e-9, `pack r(${f})`);
            near(packed[index + 1]!, g2, 1e-6, `pack g(${f})`);
          }
          near(packed[index]! * 1024, Math.round(packed[index]! * 1024), 1e-4, `pack r(${f}) is a multiple of 1/1024`);
          expect(Math.abs(packed[index + 1]!)).toBeLessThanOrEqual(1 / 2048 + 1e-6);
          near(packed[index + 3]!, f, 1e-6, `unpack(pack(${f}))`);
          near(packed[index + 2]!, fadeOf(f, coverage, deltaSeconds, lifetime), 1e-6, `fade(${f}, ${coverage}, ${deltaSeconds}, ${lifetime})`);
          // Coverage over J in [-1, 2] and unpack of an arbitrary pair.
          const jacobian = -1 + 3 * f;
          near(coverageValues[index]!, coverageOf(jacobian, threshold, softness), 2e-6, `coverage(${jacobian}, ${threshold}, ${softness})`);
          near(coverageValues[index + 1]!, f + (f / 2 - 0.1), 1e-6, `unpack(${f}, ${f / 2 - 0.1})`);
        }
        expect(ties).toBeLessThan(8);
      }
    } finally {
      foam.dispose();
    }
  });

  mathTest('oceanFoamSample returns r + g of the map at a rest position, with repeat addressing: texel centres exact, between them within the filter tolerance, a whole patch away the same', async (g) => {
    const input = await crossed(g);
    const size = 128;
    const { foam, parameters } = await createFoam(g, input.texture, { size, patchSize: 256, threshold: 0.9, softness: 0.5 });
    try {
      step(g, foam, 0);
      const map = await readFoam(foam);
      const field = mapField(map, size);
      expect(Math.max(...map)).toBeGreaterThan(0.5);
      expect(parameters.patchSize).toBe(256);
      const inputs = { field: input.texture, fieldSampler: repeatLinear(g), map: foam.texture, mapSampler: foam.sampler };
      const scale = 256 / size;
      const cases = [
        { name: 'texel centres', origin: [1.5 * scale, 1.5 * scale], stride: 4 * scale, tolerance: 2e-5 },
        { name: 'between texels', origin: [1.0 * scale, 2.25 * scale], stride: 3.7 * scale, tolerance: 4e-3 },
        { name: 'a patch to the right and below', origin: [1.0 * scale + 256, 2.25 * scale + 256], stride: 3.7 * scale, tolerance: 4e-3 },
        { name: 'a patch to the left and above', origin: [1.0 * scale - 256, 2.25 * scale - 256], stride: 3.7 * scale, tolerance: 4e-3 },
      ];
      for (const { name, origin, stride, tolerance } of cases) {
        const values = await runProbe(g, inputs, { patchSize: 256, origin: origin as [number, number], step: stride });
        let worst = 0;
        let peak = 0;
        for (let j = 0; j < PROBES; j++) {
          for (let i = 0; i < PROBES; i++) {
            const p = [origin[0]! + i * stride, origin[1]! + j * stride] as const;
            const want = sampleChannel(field, p[0] / 256, p[1] / 256, 0);
            worst = Math.max(worst, Math.abs(values[(j * PROBES + i) * 4 + 2]! - want));
            peak = Math.max(peak, want);
          }
        }
        console.info(`oceanFoamSample ${name}: max |sample - reference| ${worst.toExponential(2)} (tolerance ${tolerance}), peak ${peak.toFixed(3)}`);
        expect(peak).toBeGreaterThan(0.3);
        expect(worst).toBeLessThan(tolerance);
      }
    } finally {
      foam.dispose();
    }
  });
});

describe('with the real fft-ocean item', () => {
  interface OceanRun {
    /** Mean of the instant coverage at the last frame, by the CPU reference from a read-back of `ocean.texture`. */
    C: number;
    mapMean: number;
    mapMax: number;
    minJacobian: number;
    /** Mean of the displacement's height channel (raw, before the scale) weighted by the instant coverage: above 0 when foam is on crests. */
    crestHeight: number;
  }

  interface OceanRunOptions {
    threshold?: number;
    scale?: Scale;
    frames?: number;
  }

  /** `frames` (120) frames at 60 per second: fft-ocean at its defaults, then the foam; `threshold` undefined is the item's default. */
  async function runOcean(g: NodeGpu, { threshold, scale = [-14, 34, -14], frames = 120 }: OceanRunOptions = {}): Promise<OceanRun> {
    const ocean = await createFftOcean(g);
    const { foam, parameters } = await createFoam(g, ocean.texture, { patchSize: ocean.patchSize, scale, ...(threshold === undefined ? {} : { threshold }) });
    try {
      for (let index = 0; index < frames; index++) {
        frame(g, (current) => {
          ocean.encode(current, index / 60);
          foam.encode(current, 1 / 60);
        });
      }
      const values = await ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
      const width = ocean.texture.size[0];
      const jacobian = jacobianMap({ data: values, width, stride: 4 }, parameters, width);
      const map = await readFoam(foam);
      const coverage = jacobian.map((value) => coverageOf(value, parameters.threshold, parameters.softness));
      let weighted = 0;
      let total = 0;
      for (let i = 0; i < coverage.length; i++) {
        weighted += coverage[i]! * values[i * 4 + 1]!;
        total += coverage[i]!;
      }
      return {
        C: mean(coverage),
        crestHeight: total > 0 ? weighted / total : 0,
        mapMean: mean(map),
        mapMax: Math.max(...map),
        minJacobian: Math.min(...jacobian),
      };
    } finally {
      foam.dispose();
      ocean.dispose();
    }
  }

  mathTest('measures C and the map mean for the thresholds a default could be (0.5, 0.75, 0.9, 1.0): the table the default is chosen from', async (g) => {
    const rows: { threshold: number; run: OceanRun }[] = [];
    for (const threshold of [0.5, 0.75, 0.9, 1.0]) rows.push({ threshold, run: await runOcean(g, { threshold }) });
    console.info(
      `ocean-foam real ocean, 120 frames at 60 / s, defaults, scale [-14, 34, -14], softness 0.325, lifetime 4 (min J ${rows[0]!.run.minJacobian.toFixed(3)}):\n` +
        rows
          .map(({ threshold, run }) => `  threshold ${threshold}: C = ${run.C.toFixed(5)}, map mean ${run.mapMean.toFixed(5)} (${run.C > 0 ? (run.mapMean / run.C).toFixed(2) : 'n/a'} C), map max ${run.mapMax.toFixed(3)}`)
          .join('\n'),
    );
    // A lower threshold never gives more foam.
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]!.run.C).toBeGreaterThanOrEqual(rows[i - 1]!.run.C);
      expect(rows[i]!.run.mapMean).toBeGreaterThanOrEqual(rows[i - 1]!.run.mapMean);
    }
  }, 120_000);

  mathTest("the item's defaults on the real ocean: there is foam (C >= 0.005) at two times, it persists (map mean >= 2 C), the sea is not white (map mean <= 0.5)", async (g) => {
    // Two times: C moves with the waves, so one time alone would pass or fail on the choice of the frame.
    for (const frames of [120, 300]) {
      const { C, mapMean, mapMax } = await runOcean(g, { frames });
      console.info(`ocean-foam real ocean at the item's defaults after ${frames} frames: C ${C.toFixed(5)}, map mean ${mapMean.toFixed(5)}, map max ${mapMax.toFixed(3)}`);
      expect(C, `C = ${C} at the default threshold after ${frames} frames (the table of the test above has the candidates)`).toBeGreaterThanOrEqual(0.005);
      expect(mapMean).toBeGreaterThanOrEqual(2 * C);
      expect(mapMean).toBeLessThanOrEqual(0.5);
    }
  }, 120_000);

  mathTest('foam is on the crests of the real sea with the signs [-choppy, height, -choppy], and in the troughs with the signs dropped', async (g) => {
    const right = await runOcean(g);
    const dropped = await runOcean(g, { scale: [14, 34, 14] });
    console.info(`ocean-foam real ocean, coverage-weighted height (raw channel): [-14, 34, -14] ${right.crestHeight.toFixed(5)}, [14, 34, 14] ${dropped.crestHeight.toFixed(5)}`);
    expect(right.crestHeight).toBeGreaterThan(0);
    expect(dropped.crestHeight).toBeLessThan(0);
  }, 120_000);
});
