/**
 * Filter tests of the pyramid bloom on the native adapter. The inputs are texel data written into a
 * texture with `queue.writeTexture`; the only render before the bloom is a 1:1 `textureLoad` copy
 * into a target, because a target is what `encode` takes and vgpu has no texture upload for one.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import type { Target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';

import { createPyramidBloom, type PyramidBloomOptions } from './pyramid-bloom';

type NodeGpu = Awaited<ReturnType<typeof init>>;
type Pixel = readonly [number, number, number, number];

const FORMAT = 'rgba16float';
// Exact copy of one texel per fragment: a Target is the only input `encode` accepts.
const COPY_SHADER = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
    return textureLoad(src, vec2i(position.xy), 0);
  }
`);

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

/** Skips the test with a reason and returns undefined when there is no native adapter. */
function native(context: { skip(note?: string): never }): NodeGpu {
  // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
  if (!gpu && process.env.VGPU_DOCKER_TEST) throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
  if (!gpu) context.skip(`native WebGPU adapter unavailable: ${unavailable ?? 'init() failed'}`);
  return gpu!;
}

const halfScratch = new Float32Array(1);
const halfBits = new Uint32Array(halfScratch.buffer);

/** float32 to IEEE half, round to nearest even. Subnormal halves flush to zero; overflow gives infinity. */
function toHalf(value: number): number {
  halfScratch[0] = value;
  const bits = halfBits[0]!;
  const sign = (bits >>> 16) & 0x8000;
  const exponent = ((bits >>> 23) & 0xff) - 127 + 15;
  const mantissa = bits & 0x7fffff;
  if (exponent >= 31) return sign | 0x7c00;
  if (exponent <= 0) return sign;
  // Round to nearest, ties to even, like the GPU; a carry out of the mantissa bumps the exponent.
  let rounded = (exponent << 10) | (mantissa >>> 13);
  const remainder = mantissa & 0x1fff;
  if (remainder > 0x1000 || (remainder === 0x1000 && (rounded & 1) === 1)) rounded++;
  return sign | rounded;
}

/** The value a half-precision texel stores for `value`: what the reference rounds each level to. */
function roundToHalf(value: number): number {
  const bits = toHalf(value);
  const exponent = (bits >>> 10) & 0x1f;
  const mantissa = bits & 0x3ff;
  const sign = bits & 0x8000 ? -1 : 1;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/** An rgba16float target holding `pixel(x, y)` for every texel, written as texture data. */
function inputTarget(g: NodeGpu, size: readonly [number, number], pixel: (x: number, y: number) => Pixel): Target {
  const [width, height] = size;
  const data = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixel(x, y);
      for (let c = 0; c < 4; c++) data[(y * width + x) * 4 + c] = toHalf(value[c]!);
    }
  }
  const source = texture(g, { kind: '2d', size: [width, height], format: FORMAT, usage: ['texture_binding', 'copy_dst'] });
  g.gpu.queue.writeTexture(
    { texture: source.gpu },
    data,
    { bytesPerRow: width * 8, rowsPerImage: height },
    { width, height },
  );
  const copy = effect(g, COPY_SHADER, { label: 'pyramid-bloom-test-copy', set: { src: source } });
  const input = target(g, { size: [width, height], format: FORMAT });
  frame(g, (current) => current.pass(input, copy));
  return input;
}

function read(color: Target['color']): Promise<Float32Array> {
  return color.readFloats({ mipLevel: 0, region: 'all' });
}

interface BloomRun {
  /** Level 0 after the whole chain, multiplied by `scale`: the bloom image. */
  bloom: Float32Array;
  /** Level 0 as stored, before the multiplication by `scale`. */
  level0: Float32Array;
  /** The composite of input and bloom. */
  output: Float32Array;
  /** The input as it was stored in the target. */
  input: Float32Array;
  levels: number;
}

async function run(
  g: NodeGpu,
  size: readonly [number, number],
  pixel: (x: number, y: number) => Pixel,
  options: Partial<PyramidBloomOptions>,
): Promise<BloomRun> {
  const input = inputTarget(g, size, pixel);
  const output = target(g, { size, format: FORMAT });
  const bloom = createPyramidBloom(g, { size, ...options });
  try {
    frame(g, (current) => bloom.encode(current, input, output));
    const level0 = await read(bloom.texture.color);
    const scaled = level0.map((value) => value * bloom.scale);
    return { bloom: scaled, level0, output: await read(output.color), input: await read(input.color), levels: bloom.levels };
  } finally {
    bloom.dispose();
  }
}

function maxDifference(a: Float32Array, b: Float32Array, components = [0, 1, 2]): number {
  expect(a.length).toBe(b.length);
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    if (components.includes(i % 4)) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  }
  return max;
}

function maxOf(values: Float32Array, components = [0, 1, 2]): number {
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (components.includes(i % 4)) max = Math.max(max, values[i]!);
  }
  return max;
}

// --- CPU reference, written from decisions.md D2 only (not from the WGSL). float64, rgb. ---

interface RgbImage {
  width: number;
  height: number;
  /** width * height * 3 values, row by row. */
  data: Float64Array;
}

function rgbImage(rgba: Float32Array, size: readonly [number, number]): RgbImage {
  const data = new Float64Array(size[0] * size[1] * 3);
  for (let i = 0; i < size[0] * size[1]; i++) for (let c = 0; c < 3; c++) data[i * 3 + c] = rgba[i * 4 + c]!;
  return { width: size[0], height: size[1], data };
}

type Rgb = [number, number, number];

/** Bilinear, clamp-to-edge sample at the uv (texel centres at (i + 0.5) / size). */
function sampleBilinear(image: RgbImage, u: number, v: number): Rgb {
  const x = u * image.width - 0.5;
  const y = v * image.height - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (ix: number, iy: number, c: number) =>
    image.data[(Math.min(Math.max(iy, 0), image.height - 1) * image.width + Math.min(Math.max(ix, 0), image.width - 1)) * 3 + c]!;
  const out: Rgb = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] =
      at(x0, y0, c) * (1 - fx) * (1 - fy) +
      at(x0 + 1, y0, c) * fx * (1 - fy) +
      at(x0, y0 + 1, c) * (1 - fx) * fy +
      at(x0 + 1, y0 + 1, c) * fx * fy;
  }
  return out;
}

const luma = (rgb: Rgb): number => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
const scale = (rgb: Rgb, factor: number): Rgb => [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
const sum = (...values: Rgb[]): Rgb => [
  values.reduce((total, value) => total + value[0], 0),
  values.reduce((total, value) => total + value[1], 0),
  values.reduce((total, value) => total + value[2], 0),
];

/** D2 downsample: 13 taps, offsets in source texels; with `firefly`, the five weighted boxes. */
function referenceDownsample(source: RgbImage, firefly: boolean): RgbImage {
  const width = source.width >> 1;
  const height = source.height >> 1;
  const data = new Float64Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const tap = (dx: number, dy: number) => sampleBilinear(source, u + dx / source.width, v + dy / source.height);
      const a = tap(-2, -2);
      const b = tap(0, -2);
      const c = tap(2, -2);
      const d = tap(-2, 0);
      const e = tap(0, 0);
      const f = tap(2, 0);
      const g = tap(-2, 2);
      const h = tap(0, 2);
      const i = tap(2, 2);
      const j = tap(-1, -1);
      const k = tap(1, -1);
      const l = tap(-1, 1);
      const m = tap(1, 1);
      let result: Rgb;
      if (firefly) {
        const box = (...taps: Rgb[]): Rgb => scale(sum(...taps), 0.25);
        const weighted = (weight: number, value: Rgb): Rgb => scale(value, weight / (1 + luma(value)));
        result = sum(
          weighted(0.5, box(j, k, l, m)),
          weighted(0.125, box(a, b, d, e)),
          weighted(0.125, box(b, c, e, f)),
          weighted(0.125, box(d, e, g, h)),
          weighted(0.125, box(e, f, h, i)),
        );
      } else {
        result = sum(
          scale(e, 0.125),
          scale(sum(a, c, g, i), 0.03125),
          scale(sum(b, d, f, h), 0.0625),
          scale(sum(j, k, l, m), 0.125),
        );
      }
      data.set(result, (y * width + x) * 3);
    }
  }
  return { width, height, data };
}

/** D2 upsample: 3 x 3 tent of `smaller` at the uv of each texel of a `width` x `height` image. */
function referenceUpsample(smaller: RgbImage, width: number, height: number, radius: number): RgbImage {
  const weights = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  const data = new Float64Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const taps: Rgb[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          taps.push(scale(sampleBilinear(smaller, u + (dx * radius) / smaller.width, v + (dy * radius) / smaller.height), weights[(dy + 1) * 3 + dx + 1]! / 16));
        }
      }
      data.set(sum(...taps), (y * width + x) * 3);
    }
  }
  return { width, height, data };
}

/** D2 chain: down[0..N-1], then up[i] = down[i] + upsample(up[i + 1]); the bloom is up[0] / N. */
function referenceBloom(input: RgbImage, levels: number, firefly: boolean, radius: number): RgbImage {
  // Every level is stored as rgba16float: round after each write, as the targets do.
  const stored = (image: RgbImage): RgbImage => ({ ...image, data: image.data.map(roundToHalf) });
  const down: RgbImage[] = [];
  for (let i = 0; i < levels; i++) {
    down.push(stored(referenceDownsample(i === 0 ? input : down[i - 1]!, i === 0 && firefly)));
  }
  let up = down[levels - 1]!;
  // The upsample output is written as half precision, then blended (added) into the stored level.
  for (let i = levels - 2; i >= 0; i--) {
    const spread = referenceUpsample(up, down[i]!.width, down[i]!.height, radius);
    up = stored({ width: spread.width, height: spread.height, data: spread.data.map((value, index) => roundToHalf(value) + down[i]!.data[index]!) });
  }
  return { ...up, data: up.data.map((value) => value / levels) };
}

describe('pyramid bloom filters on the native adapter', () => {
  it('a constant image stays constant through the chain and the composite (no firefly suppression)', async (context) => {
    const g = native(context);
    const constant: Pixel = [0.25, 0.5, 1, 1];
    // The last case leaves `fireflySuppression` out: the default is off, so the image stays constant too.
    const cases: Partial<PyramidBloomOptions>[] = [
      { fireflySuppression: false, intensity: 1 },
      { fireflySuppression: false, intensity: 0.5 },
      { fireflySuppression: false, intensity: 0.04 },
      { intensity: 1 },
    ];
    for (const options of cases) {
      const result = await run(g, [256, 128], () => constant, options);
      expect(result.levels).toBe(6);
      for (let i = 0; i < result.bloom.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          expect(Math.abs(result.bloom[i + c]! - constant[c]!)).toBeLessThan(1e-3);
          expect(Math.abs(result.output[i + c]! - constant[c]!)).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('suppresses a single very bright texel only when firefly suppression is on', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 64];
    const firefly: Pixel = [1000, 1000, 1000, 1];
    const pixel = (x: number, y: number): Pixel => (x === 32 && y === 32 ? firefly : [0, 0, 0, 1]);
    // One level: level 0 is exactly the first downsample, with nothing added by the upsample chain.
    const suppressed = await run(g, size, pixel, { levels: 1, fireflySuppression: true });
    const plain = await run(g, size, pixel, { levels: 1, fireflySuppression: false });
    const suppressedPeak = maxOf(suppressed.bloom);
    const plainPeak = maxOf(plain.bloom);
    // The brief's bounds: below 5 with suppression, above 50 without it.
    expect(suppressedPeak).toBeLessThan(5);
    expect(plainPeak).toBeGreaterThan(50);
    // The values worked out from D2. The level-0 taps sit on texel boundaries, so the bright texel
    // is inside the footprint of two taps (e and one of j, k, l, m), each a bilinear mean of 250.
    //   without suppression: 2 * 0.125 * 250 = 62.5
    //   with suppression: the centre box and each of the four corner boxes hold one such tap, so
    //   each box is 62.5 and the result is (0.5 + 4 * 0.125) * 62.5 / 63.5 = 0.98425
    expect(Math.abs(plainPeak / 62.5 - 1)).toBeLessThan(1e-3);
    expect(Math.abs(suppressedPeak / (62.5 / 63.5) - 1)).toBeLessThan(1e-3);
    // The firefly is also tamed after the whole chain, not only in level 0.
    const chain = await run(g, size, pixel, { fireflySuppression: true });
    expect(maxOf(chain.bloom)).toBeLessThan(5);
  });

  it('applies firefly suppression to the first downsample only', async (context) => {
    const g = native(context);
    // A constant image of luma 1: every box of the first downsample is scaled by 1 / (1 + 1), so
    // level 0 is 0.5. Level 1 is a plain downsample (0.5); with suppression there too it would be
    // 0.5 / 1.5. The bloom is (down0 + upsample(down1)) / 2 = (0.5 + 0.5) / 2 = 0.5, not 0.4167.
    const result = await run(g, [64, 64], () => [1, 1, 1, 1], { levels: 2, fireflySuppression: true });
    expect(result.levels).toBe(2);
    for (let i = 0; i < result.bloom.length; i += 4) {
      for (let c = 0; c < 3; c++) expect(Math.abs(result.bloom[i + c]! - 0.5)).toBeLessThan(2e-3);
    }
  });

  it('applies set({ intensity }) to the next encode', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 64];
    const pixel = (x: number, y: number): Pixel => (x >= 28 && x < 36 && y >= 28 && y < 36 ? [16, 16, 16, 1] : [0.25, 0.25, 0.25, 1]);
    const input = inputTarget(g, size, pixel);
    const output = target(g, { size, format: FORMAT });
    const encode = async (create: number, later?: number): Promise<Float32Array> => {
      const bloom = createPyramidBloom(g, { size, intensity: create });
      try {
        if (later !== undefined) bloom.set({ intensity: later });
        frame(g, (current) => bloom.encode(current, input, output));
        return await read(output.color);
      } finally {
        bloom.dispose();
      }
    };
    const unchanged = await encode(0);
    const direct = await encode(1);
    const changed = await encode(0, 1);
    expect(maxDifference(direct, unchanged)).toBeGreaterThan(0.5);
    expect(maxDifference(changed, direct)).toBeLessThan(1e-6);
  });

  it('matches a CPU reference written from D2 at every texel (off-centre coloured texel)', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 48];
    // One coloured, off-centre texel of a dark grey image: not symmetric, not grey, bright enough
    // for the firefly weights to matter (a box of it has luma about 21).
    const lit: Pixel = [200, 60, 8, 1];
    const pixel = (x: number, y: number): Pixel => (x === 21 && y === 9 ? lit : [0.02, 0.02, 0.02, 1]);
    const cases: { levels: number; fireflySuppression: boolean }[] = [
      { levels: 1, fireflySuppression: false },
      { levels: 1, fireflySuppression: true },
      { levels: 2, fireflySuppression: false },
      { levels: 2, fireflySuppression: true },
      { levels: 3, fireflySuppression: false },
    ];
    for (const { levels, fireflySuppression } of cases) {
      const name = `${levels} level(s), firefly ${fireflySuppression}`;
      const result = await run(g, size, pixel, { levels, fireflySuppression });
      expect(result.levels, name).toBe(levels);
      const expected = referenceBloom(rgbImage(result.input, size), levels, fireflySuppression, 1);
      const [width, height] = [size[0] >> 1, size[1] >> 1];
      let worst = 0;
      let worstAt = '';
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (let c = 0; c < 3; c++) {
            const got = result.bloom[(y * width + x) * 4 + c]!;
            const want = expected.data[(y * width + x) * 3 + c]!;
            // The reference is float64. The GPU stores half precision and its bilinear weights have
            // about 8 bits, which cost up to 2.4e-3 relative on Metal here; a wrong weight, offset
            // or texel size is far larger. The 1e-3 in the denominator is a floor for the tails.
            const error = Math.abs(got - want) / (Math.abs(want) + 1e-3);
            if (error > worst) {
              worst = error;
              worstAt = `texel (${x}, ${y}) channel ${c}: got ${got}, want ${want}`;
            }
          }
        }
      }
      expect(worst, `${name}: ${worstAt}`).toBeLessThan(5e-3);
      // The reference must see the lit texel: a flat result would make the comparison vacuous.
      expect(maxOf(result.bloom), name).toBeGreaterThan(0.2);
      // The upsample adds colour only: level 0 keeps the alpha the downsample wrote.
      for (let i = 3; i < result.level0.length; i += 4) expect(result.level0[i]).toBe(1);
    }
  });

  it('gives a result symmetric under horizontal and vertical flips for a centred 2 x 2 block', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 64];
    const block = (x: number, y: number): Pixel => (x >= 31 && x <= 32 && y >= 31 && y <= 32 ? [1, 1, 1, 1] : [0, 0, 0, 1]);
    for (const fireflySuppression of [false, true]) {
      const result = await run(g, size, block, { fireflySuppression, intensity: 1 });
      const sides: [string, Float32Array, number][] = [
        ['bloom', result.bloom, 32],
        ['composite', result.output, 64],
      ];
      for (const [name, values, width] of sides) {
        // Guard against a vacuous pass: the block must have bloomed into more than a few texels.
        expect(maxOf(values), `${name} peak`).toBeGreaterThan(0.01);
        let flipX = 0;
        let flipY = 0;
        for (let y = 0; y < width; y++) {
          for (let x = 0; x < width; x++) {
            for (let c = 0; c < 3; c++) {
              const value = values[(y * width + x) * 4 + c]!;
              flipX = Math.max(flipX, Math.abs(value - values[(y * width + (width - 1 - x)) * 4 + c]!));
              flipY = Math.max(flipY, Math.abs(value - values[((width - 1 - y) * width + x) * 4 + c]!));
            }
          }
        }
        expect(flipX, `${name} horizontal flip, firefly ${fireflySuppression}`).toBeLessThan(1e-4);
        expect(flipY, `${name} vertical flip, firefly ${fireflySuppression}`).toBeLessThan(1e-4);
      }
    }
  });

  // On llvmpipe, the software adapter of the docker-gpu job of CI, the output was measured 2^-7 from the input.
  const unchangedOnLlvmpipe = 'measured up to 2^-7 from the input';
  it(`returns the input unchanged at intensity 0 [skipped on llvmpipe: ${unchangedOnLlvmpipe}]`, async (context) => {
    const g = native(context);
    if (/llvmpipe/i.test(g.adapter.name)) context.skip(`llvmpipe: ${unchangedOnLlvmpipe}`);
    // Deterministic HDR values on a 1/16 grid (exact in half precision), alpha varying too.
    const hash = (x: number, y: number, salt: number): number => {
      let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
      h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
      return (h ^ (h >>> 16)) >>> 0;
    };
    const pixel = (x: number, y: number): Pixel => [
      (hash(x, y, 1) % 161) / 16,
      (hash(x, y, 2) % 161) / 16,
      (hash(x, y, 3) % 161) / 16,
      (hash(x, y, 4) % 17) / 16,
    ];
    for (const fireflySuppression of [true, false]) {
      const result = await run(g, [128, 96], pixel, { intensity: 0, fireflySuppression });
      expect(maxOf(result.input, [0, 1, 2, 3])).toBeGreaterThan(5); // the input really is HDR
      expect(maxDifference(result.output, result.input, [0, 1, 2, 3])).toBeLessThan(1e-6);
    }
  });

  it('mixes the input and the bloom linearly with the intensity', async (context) => {
    const g = native(context);
    const pixel = (x: number, y: number): Pixel => ((x >> 3) + (y >> 3)) % 2 === 0 ? [8, 4, 2, 1] : [0.25, 0.25, 0.25, 1];
    const size: [number, number] = [128, 128];
    const none = await run(g, size, pixel, { intensity: 0 });
    const full = await run(g, size, pixel, { intensity: 1 });
    const quarter = await run(g, size, pixel, { intensity: 0.25 });
    // The glow must differ from the input, or the mix is not tested.
    expect(maxDifference(full.output, none.output)).toBeGreaterThan(0.5);
    for (let i = 0; i < quarter.output.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const expected = 0.75 * none.output[i + c]! + 0.25 * full.output[i + c]!;
        expect(Math.abs(quarter.output[i + c]! - expected)).toBeLessThan(0.01 + 2e-3 * Math.abs(expected));
      }
    }
  });

  it('reaches the upsample passes with `radius`, as a factory option and through set()', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 64];
    const input = inputTarget(g, size, (x, y) => (x >= 28 && x < 36 && y >= 28 && y < 36 ? [16, 16, 16, 1] : [0, 0, 0, 1]));
    const sample = async (options: Partial<PyramidBloomOptions>, radiusBeforeEncode?: number): Promise<Float32Array> => {
      const bloom = createPyramidBloom(g, { size, fireflySuppression: false, ...options });
      try {
        if (radiusBeforeEncode !== undefined) bloom.set({ radius: radiusBeforeEncode });
        frame(g, (current) => bloom.encodeBloom(current, input));
        return await read(bloom.texture.color);
      } finally {
        bloom.dispose();
      }
    };
    const narrow = await sample({ radius: 1 });
    const wide = await sample({ radius: 3 });
    const widened = await sample({ radius: 1 }, 3);
    expect(maxDifference(narrow, wide)).toBeGreaterThan(0.05);
    expect(maxDifference(widened, wide)).toBeLessThan(1e-6);
  });

  it('does not change its input', async (context) => {
    const g = native(context);
    const size: [number, number] = [64, 64];
    const input = inputTarget(g, size, (x, y) => [x / 8, y / 8, (x + y) / 16, 1]);
    const output = target(g, { size, format: FORMAT });
    const before = await read(input.color);
    const bloom = createPyramidBloom(g, { size });
    try {
      frame(g, (current) => bloom.encode(current, input, output));
      expect(maxDifference(await read(input.color), before, [0, 1, 2, 3])).toBe(0);
    } finally {
      bloom.dispose();
    }
  });
});
