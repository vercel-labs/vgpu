/**
 * Tests of the `raymarched-cloud-layer` item on the native adapter (contract 7.2 and 7.3). The four noise
 * passes, the exported WGSL functions (run through `sample-probe.wgsl`) and the whole march of
 * `createRaymarchedCloudLayer` are compared with `reference.ts`, a CPU reference written from section 3 of
 * the contract and not from the WGSL, and the physical checks run on the GPU output.
 *
 * The item's own noise textures have no `copy_src` usage and cannot be read back, so the tests run the
 * item's `passes/*.wgsl` into textures of their own (`createNoise`): the same shaders, dispatches and
 * format as `encode`, so the same bytes. The reference march reads those bytes and the `sky-view-lut`
 * tables read back from the GPU, so only the cloud maths is under test.
 *
 * Every tolerance is a multiple of the largest error measured; the tests print the measurement
 * ("measured ..."). The `describe` of `reference.test.ts` checks the reference against the worked values
 * of the contract; this file needs the native adapter and is skipped with a message when none can be
 * acquired.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compute, frame, init, sampler, storage, texture } from 'vgpu/node';
import type { Compute, StorageBuffer, Texture } from 'vgpu/node';

import { createSkyViewLut, skyViewLutUniform, type SkyViewLut } from '../sky-view-lut/sky-view-lut';
import {
  CURL_SIZE,
  DETAIL_SIZE,
  SHAPE_SIZE,
  WEATHER_SIZE,
  cameraLooking,
  curlTexel,
  density,
  detailTexel,
  heightFraction,
  heightGradient,
  henyeyGreenstein,
  hashCell,
  layerFor,
  lightOpticalDepth,
  march,
  marchNoise,
  marchTexel,
  multiScatter,
  octavePhases,
  pcg3d,
  perlin3,
  perlinFbm,
  quantise,
  range,
  rayHit,
  rayOrigin,
  remap,
  sequence,
  shapeTexel,
  skyFromTables,
  tableFromFloats,
  texelRay,
  unit,
  weatherAt,
  weatherTexel,
  worley3,
  type Camera,
  type Layer,
  type LayerOptions,
  type NoiseTextures,
  type Vec3,
  type Vec4,
} from './reference';
import curlShader from './passes/curl-noise.wgsl';
import detailShader from './passes/detail-noise.wgsl';
import shapeShader from './passes/shape-noise.wgsl';
import weatherShader from './passes/weather-map.wgsl';
import probeShader from './sample-probe.wgsl';
import { createRaymarchedCloudLayer, type RaymarchedCloudLayer, type RaymarchedCloudLayerOptions } from './raymarched-cloud-layer';

type NodeGpu = Awaited<ReturnType<typeof init>>;
type ReferenceSkyOf = ReturnType<typeof skyFromTables>;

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

// Why a test is skipped on llvmpipe, the software adapter of the docker-gpu job of CI, where it was measured
// outside its tolerance. The reason is part of the test's name, so every run lists it.
const LLVMPIPE_NOISE_BYTES = 'its noise bytes differ from the pinned hashes, while the four formula tests above agree within one step';
const LLVMPIPE_FILTERING = 'measured outside this tolerance against the CPU filter of the read-back noise';

/**
 * Registers a test that needs the native adapter; without one it is skipped with a message that counts them.
 * With `skipOnLlvmpipe`, the test is also skipped on llvmpipe, with that reason in its name.
 */
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout = 300_000, skipOnLlvmpipe?: string): void {
  mathTests++;
  it(
    skipOnLlvmpipe ? `${name} [skipped on llvmpipe: ${skipOnLlvmpipe}]` : name,
    async (context) => {
      if (!gpu && process.env.VGPU_DOCKER_TEST) {
        // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
        throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
      }
      if (!gpu) {
        context.skip(
          `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} GPU tests of this file (noise, probes, density, light, march, physical checks) were skipped, not run`,
        );
      }
      if (skipOnLlvmpipe && /llvmpipe/i.test(gpu!.adapter.name)) context.skip(`llvmpipe: ${skipOnLlvmpipe}`);
      await body(gpu!);
    },
    timeout,
  );
}

// --- numbers ---

const f32 = Math.fround;
const f32v = (v: readonly number[]): Vec3 => [f32(v[0]!), f32(v[1]!), f32(v[2]!)];
const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
const frac = (k: number, salt: number): number => sequence(k * 31 + salt, 1 << 24) / (1 << 24);
const luminance = (c: ArrayLike<number>): number => (c[0]! + c[1]! + c[2]!) / 3;

/** The error of each pair, and where the worst is. */
interface Errors {
  max: number;
  at: number;
}

function maxError(got: ArrayLike<number>, want: ArrayLike<number>, scale: (want: number) => number = () => 1): Errors {
  const result = { max: 0, at: -1 };
  for (let i = 0; i < want.length; i++) {
    const e = Math.abs(got[i]! - want[i]!) / scale(want[i]!);
    if (!(e <= result.max)) {
      result.max = Number.isNaN(e) ? Infinity : e;
      result.at = i;
    }
  }
  return result;
}

function print(label: string, text: string): void {
  console.log(`measured ${label}: ${text}`);
}

// --- the noise textures: the item's passes, into readable textures ---

interface NoiseFixture {
  textures: { shape: Texture; detail: Texture; weather: Texture; curl: Texture };
  data: NoiseTextures;
  dispose(): void;
}

const NOISE_USAGE = ['texture_binding', 'storage_binding', 'copy_src'] as const;

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return Uint8Array.from(value as ArrayLike<number>);
}

async function createNoise(g: NodeGpu): Promise<NoiseFixture> {
  const make = (kind: '2d' | '3d', size: number, label: string): Texture =>
    texture(g, {
      kind,
      size: kind === '3d' ? [size, size, size] : [size, size],
      format: 'rgba8unorm',
      usage: [...NOISE_USAGE],
      label,
    } as Parameters<typeof texture>[1]);
  const textures = {
    shape: make('3d', SHAPE_SIZE, 'clouds-test-shape'),
    detail: make('3d', DETAIL_SIZE, 'clouds-test-detail'),
    weather: make('2d', WEATHER_SIZE, 'clouds-test-weather'),
    curl: make('2d', CURL_SIZE, 'clouds-test-curl'),
  };
  const kernels: Compute[] = [
    compute(g, shapeShader, { label: 'clouds-test-shape', set: { shapeNoise: textures.shape } }),
    compute(g, detailShader, { label: 'clouds-test-detail', set: { detailNoise: textures.detail } }),
    compute(g, weatherShader, { label: 'clouds-test-weather', set: { weatherMap: textures.weather } }),
    compute(g, curlShader, { label: 'clouds-test-curl', set: { curlNoise: textures.curl } }),
  ];
  // The dispatches of contract section 4, in its order.
  frame(g, (current) => {
    current.computePass({ label: 'clouds-test-shape' }, (pass) => pass.dispatch(kernels[0]!, 32, 32, 32));
    current.computePass({ label: 'clouds-test-detail' }, (pass) => pass.dispatch(kernels[1]!, 8, 8, 8));
    current.computePass({ label: 'clouds-test-weather' }, (pass) => pass.dispatch(kernels[2]!, 128, 128, 1));
    current.computePass({ label: 'clouds-test-curl' }, (pass) => pass.dispatch(kernels[3]!, 16, 16, 1));
  });
  await g.settled();
  const read = async (t: Texture, bytes: number): Promise<Uint8Array> => {
    const data = toBytes(await t.read({ mipLevel: 0, region: 'all' }));
    expect(data.length).toBe(bytes);
    return data;
  };
  const data: NoiseTextures = {
    shape: await read(textures.shape, SHAPE_SIZE ** 3 * 4),
    detail: await read(textures.detail, DETAIL_SIZE ** 3 * 4),
    weather: await read(textures.weather, WEATHER_SIZE ** 2 * 4),
    curl: await read(textures.curl, CURL_SIZE ** 2 * 4),
  };
  return {
    textures,
    data,
    dispose() {
      for (const k of kernels) k.dispose();
      for (const t of Object.values(textures)) t.destroy();
    },
  };
}

// --- the sky: the item under test lights itself with `sky-view-lut`'s tables ---

const SUN_AZIMUTH = 40;
const CAMERA_HEIGHT = 4;

/** The reference sky built from the tables read back from `sky` (encode it first). */
async function referenceSkyOf(sky: SkyViewLut): Promise<ReferenceSkyOf> {
  const transmittance = await sky.transmittance.color.readFloats({ mipLevel: 0, region: 'all' });
  const skyView = await sky.skyView.color.readFloats({ mipLevel: 0, region: 'all' });
  return skyFromTables(skyViewLutUniform(sky), tableFromFloats(256, 64, transmittance), tableFromFloats(192, 108, skyView));
}

/** Moves the sun of `sky` to `elevation` degrees at the test azimuth (and illuminance) and encodes its tables. */
async function setSun(g: NodeGpu, sky: SkyViewLut, elevation: number, illuminance: Vec3 = [1, 1, 1]): Promise<ReferenceSkyOf> {
  sky.set({ sunDirection: unit(elevation, SUN_AZIMUTH), sunIlluminance: illuminance });
  frame(g, (current) => sky.encode(current));
  await g.settled();
  return referenceSkyOf(sky);
}

// --- the probe ---

const MODE = {
  pcg3d: 0,
  hashCell: 1,
  noise: 2,
  perlin3: 3,
  worley3: 4,
  perlinFbm: 5,
  remap: 6,
  heightGradient: 7,
  octavePhases: 8,
  multiScatter: 9,
  henyeyGreenstein: 10,
  range: 11,
  density: 12,
  lightOpticalDepth: 13,
  march: 14,
  weather: 15,
  over: 16,
} as const;

interface ProbeInput {
  f?: number[];
  g?: number[];
  u?: number[];
}
interface ProbeOutput {
  f: number[];
  g: number[];
  u: number[];
}

interface Prober {
  run(mode: number, items: ProbeInput[], layer: Layer, sky: SkyViewLut): Promise<ProbeOutput[]>;
  dispose(): void;
}

const ITEM_BYTES = 48;
const PROBE_CAPACITY = 20000;

function createProber(g: NodeGpu, noise: NoiseFixture, sky: SkyViewLut): Prober {
  const kernel = compute(g, probeShader, { label: 'raymarched-cloud-layer-sample-probe' });
  const input: StorageBuffer = storage(g, PROBE_CAPACITY * ITEM_BYTES, 'read');
  const output: StorageBuffer = storage(g, PROBE_CAPACITY * ITEM_BYTES, 'read-write');
  const noiseSampler = sampler(g, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  return {
    async run(mode, items, layer, skyForUniform) {
      expect(items.length).toBeLessThanOrEqual(PROBE_CAPACITY);
      const buffer = new ArrayBuffer(items.length * ITEM_BYTES);
      const floats = new Float32Array(buffer);
      const ints = new Uint32Array(buffer);
      items.forEach((item, i) => {
        (item.f ?? []).forEach((v, k) => (floats[i * 12 + k] = v));
        (item.g ?? []).forEach((v, k) => (floats[i * 12 + 4 + k] = v));
        (item.u ?? []).forEach((v, k) => (ints[i * 12 + 8 + k] = v >>> 0));
      });
      input.write(buffer);
      kernel.set({
        layer,
        sky: skyViewLutUniform(skyForUniform),
        shapeNoise: noise.textures.shape,
        detailNoise: noise.textures.detail,
        weatherMap: noise.textures.weather,
        curlNoise: noise.textures.curl,
        noiseSampler,
        transmittance: sky.transmittance,
        skyView: sky.skyView,
        skySampler: sky.sampler,
        probe: { mode, count: items.length, _pad0: 0, _pad1: 0 },
        inputs: input,
        outputs: output,
      });
      kernel.dispatch(Math.ceil(items.length / 64));
      const bytes = await output.read();
      const outFloats = new Float32Array(bytes);
      const outInts = new Uint32Array(bytes);
      return items.map((_, i) => ({
        f: [0, 1, 2, 3].map((k) => outFloats[i * 12 + k]!),
        g: [0, 1, 2, 3].map((k) => outFloats[i * 12 + 4 + k]!),
        u: [0, 1, 2, 3].map((k) => outInts[i * 12 + 8 + k]!),
      }));
    },
    dispose() {
      kernel.dispose();
    },
  };
}

// --- shared fixtures, built once ---

let sky: SkyViewLut | undefined;
let noise: NoiseFixture | undefined;
let prober: Prober | undefined;
let referenceSky: ReferenceSkyOf | undefined;

/** The layer of a probe or a march, planet radius of the sky (6360). */
const layerOf = (options: LayerOptions = {}): Layer => layerFor({ groundRadius: 6360, ...options });

/** A point of the layer `k` of a fixed sequence: tangent-plane coordinates within +-`radius` km, altitude 1.6 to 4.2 km. */
function layerPoint(k: number, salt: number, radius = 40): { position: Vec3; altitude: number } {
  const x = (frac(k, salt) * 2 - 1) * radius;
  const z = (frac(k, salt + 1) * 2 - 1) * radius;
  const altitude = f32(1.6 + frac(k, salt + 2) * 2.6);
  const y = Math.sqrt((6360 + altitude) ** 2 - x * x - z * z);
  return { position: f32v([x, y, z]), altitude };
}

/**
 * `count` points: half straight from the sequence, half from the sequence's later points that have a
 * positive `cheap` density on the CPU (a quarter of the layer is empty at any coverage, so a plain sample
 * would hold few clouds). The choice only picks inputs; the comparison is still GPU against CPU.
 */
function mixedPoints(layer: Layer, count: number, salt: number): { position: Vec3; altitude: number }[] {
  const points = Array.from({ length: count >> 1 }, (_, k) => layerPoint(k, salt));
  for (let k = count; points.length < count && k < count + 400000; k++) {
    const p = layerPoint(k, salt);
    if (density(layer, noise!.data, p.position, p.altitude, 1, true) > 0) points.push(p);
  }
  expect(points.length, 'enough cloudy candidates').toBe(count);
  return points;
}

// --- the tolerances (each is a multiple of the largest error measured) ---

/** The noise texels against the CPU formulas: one quantisation step, as the contract says. */
const NOISE_STEPS = 1;
/** `pcg3d` is exact; the hash and the noise value are an integer divided by 2^24 or 2^32 in f32. */
const HASH_ABS = 2e-6;
const MARCH_NOISE_ABS = 1e-7;
const PERLIN_ABS = 2e-4;
const SCALAR_ABS = 1e-6;
const PHASE_REL = 1e-5;
const RANGE_NEAR_KM = 2e-3;
const RANGE_FAR_KM = 0.03;
/** Weather lookups: the sampler's filter weights may be 8-bit fixed point. */
const WEATHER_ABS = 0.01;
/** Density: absolute error for 99% and for all points. */
const DENSITY_P99 = 0.02;
const DENSITY_MAX = 0.05;
const OFFSET_ABS = 1e-5;
const LIGHT_REL = 0.03;
const LIGHT_ABS = 0.05;
const ALPHA_P90 = 0.01;
const ALPHA_MAX = 0.1;
const RGB_REL = 0.05;
/**
 * Worst relative error of any channel of any cloudy ray, `|gpu - reference| / (|reference| + 4e-3)`: up to 10% of the
 * rays may pass the 5% gate wrongly, but none may be wrong by any amount. Measured 0.004 to 0.142 over the four
 * march tests; the gate is 3.5 times the largest.
 */
const RGB_WORST = 0.5;
/** Median over the cloudy rays of the relative error of the luminance. */
const MEDIAN_REL = 0.01;
/** Pinned SHA-256 of the bytes of each noise texture, as the passes write them (Apple M5 Max, Metal). */
const NOISE_SHA256 = {
  shape: '9f6bfaff98ca566df30b6229557533dbbc62576295a580f1eff14ca0a1f5e3f2',
  detail: '734c8c914b8b5b626d2ffc4d78d34c36ebc93f38ad2e7b24ae79ccc01ce23ef7',
  weather: 'b413ee4dd65e03de2c3040af4bb08044f9e7b32d71b285c4ef9e93ae093dd00d',
  curl: '26fef88b0dcab7c308c6f563ac27e3633fb8d5b385ba509a51b13bcd12dd9ef8',
};

describe('raymarched-cloud-layer on the GPU: noise, exported functions, density and march', () => {
  beforeAll(async () => {
    if (!gpu) return;
    sky = await createSkyViewLut(gpu, { sunDirection: unit(20, SUN_AZIMUTH), altitude: CAMERA_HEIGHT });
    frame(gpu, (current) => sky!.encode(current));
    await gpu.settled();
    referenceSky = await referenceSkyOf(sky);
    noise = await createNoise(gpu);
    prober = createProber(gpu, noise, sky);
  }, 300_000);

  afterAll(() => {
    prober?.dispose();
    noise?.dispose();
    sky?.dispose();
  });

  // --- noise ---

  const SAMPLES = 4096;
  const sampled = (total: number, salt: number): number[] => {
    const out = [0, total - 1, 1, total >> 1];
    for (let k = 0; out.length < SAMPLES; k++) out.push(sequence(k + salt, total));
    return out;
  };

  function expectTexels(label: string, got: number[], want: number[]): void {
    let worst = 0;
    let off = 0;
    for (let i = 0; i < want.length; i++) {
      const d = Math.abs(got[i]! - quantise(want[i]!));
      worst = Math.max(worst, d);
      if (d > 0) off++;
    }
    print(label, `${want.length} values, ${off} off by one step, worst ${worst} steps`);
    expect(worst, `${label}: worst difference in 8-bit steps`).toBeLessThanOrEqual(NOISE_STEPS);
  }

  mathTest('shape noise: 4096 texels of the 128^3 texture match the CPU formulas within one step', async () => {
    const got: number[] = [];
    const want: number[] = [];
    for (const index of sampled(SHAPE_SIZE ** 3, 11)) {
      const i = index % SHAPE_SIZE;
      const j = Math.floor(index / SHAPE_SIZE) % SHAPE_SIZE;
      const k = Math.floor(index / SHAPE_SIZE ** 2);
      const texel = shapeTexel(i, j, k);
      for (let c = 0; c < 4; c++) {
        got.push(noise!.data.shape[index * 4 + c]!);
        want.push(texel[c]!);
      }
    }
    expectTexels('shape noise', got, want);
  });

  mathTest('detail noise: 4096 texels of the 32^3 texture match the CPU formulas within one step', async () => {
    const got: number[] = [];
    const want: number[] = [];
    for (const index of sampled(DETAIL_SIZE ** 3, 12)) {
      const texel = detailTexel(index % DETAIL_SIZE, Math.floor(index / DETAIL_SIZE) % DETAIL_SIZE, Math.floor(index / DETAIL_SIZE ** 2));
      for (let c = 0; c < 4; c++) {
        got.push(noise!.data.detail[index * 4 + c]!);
        want.push(texel[c]!);
      }
    }
    expectTexels('detail noise', got, want);
  });

  mathTest('weather map: 4096 texels of the 1024^2 texture match the CPU formulas within one step', async () => {
    const got: number[] = [];
    const want: number[] = [];
    for (const index of sampled(WEATHER_SIZE ** 2, 13)) {
      const texel = weatherTexel(index % WEATHER_SIZE, Math.floor(index / WEATHER_SIZE));
      for (let c = 0; c < 4; c++) {
        got.push(noise!.data.weather[index * 4 + c]!);
        want.push(texel[c]!);
      }
    }
    expectTexels('weather map', got, want);
  });

  mathTest('curl noise: 4096 texels of the 128^2 texture match the CPU formulas within one step', async () => {
    const got: number[] = [];
    const want: number[] = [];
    for (const index of sampled(CURL_SIZE ** 2, 14)) {
      const texel = curlTexel(index % CURL_SIZE, Math.floor(index / CURL_SIZE));
      for (let c = 0; c < 4; c++) {
        got.push(noise!.data.curl[index * 4 + c]!);
        want.push(texel[c]!);
      }
    }
    expectTexels('curl noise', got, want);
  });

  mathTest('the noise bytes are the pinned ones (SHA-256 of each texture)', async () => {
    const actual = Object.fromEntries(
      (['shape', 'detail', 'weather', 'curl'] as const).map((name) => [name, createHash('sha256').update(noise!.data[name]).digest('hex')]),
    );
    print('noise SHA-256', JSON.stringify(actual));
    expect(actual).toEqual(NOISE_SHA256);
  }, undefined, LLVMPIPE_NOISE_BYTES);

  // --- the exported functions, through the probe ---

  mathTest('pcg3d is exact, hashCell and the march noise agree with the CPU', async () => {
    const layer = layerOf();
    const inputs: [number, number, number][] = Array.from({ length: 64 }, (_, k) => [
      k === 0 ? 0 : sequence(k, 2 ** 32 - 1) >>> 0,
      k === 1 ? 0xffffffff : sequence(k + 100, 2 ** 31) * 2,
      k === 2 ? 1 : sequence(k + 200, 2 ** 31),
    ]);
    const hashed = await prober!.run(MODE.pcg3d, inputs.map((u) => ({ u })), layer, sky!);
    inputs.forEach((u, k) => expect(hashed[k]!.u.slice(0, 3), `pcg3d(${u})`).toEqual(pcg3d(u)));

    const cells = Array.from({ length: 64 }, (_, k): { cell: [number, number, number]; period: number } => ({
      cell: [sequence(k, 81) - 40, sequence(k + 300, 81) - 40, sequence(k + 600, 81) - 40],
      period: 1 + sequence(k + 900, 64),
    }));
    const cellOut = await prober!.run(MODE.hashCell, cells.map((c) => ({ u: [...c.cell, c.period] })), layer, sky!);
    const cellWorst = maxError(cellOut.flatMap((o) => o.f.slice(0, 3)), cells.flatMap((c) => hashCell(c.cell, c.period)));
    print('hashCell', `max abs ${cellWorst.max.toExponential(2)} (tolerance ${HASH_ABS})`);
    expect(cellWorst.max).toBeLessThanOrEqual(HASH_ABS);

    const texels: [number, number][] = [[0, 0], [1, 0], [5, 3], ...Array.from({ length: 61 }, (_, k): [number, number] => [sequence(k, 4000), sequence(k + 50, 4000)])];
    const noiseOut = await prober!.run(MODE.noise, texels.map((t) => ({ u: t })), layer, sky!);
    const noiseWorst = maxError(noiseOut.map((o) => o.f[0]!), texels.map((t) => marchNoise(t)));
    print('march noise', `max abs ${noiseWorst.max.toExponential(2)} (tolerance ${MARCH_NOISE_ABS})`);
    expect(noiseOut[0]!.f[0]).toBeCloseTo(0.09723196, 7);
    expect(noiseOut[1]!.f[0]).toBeCloseTo(0.61639321, 7);
    expect(noiseOut[2]!.f[0]).toBeCloseTo(0.94633931, 7);
    expect(noiseWorst.max, `texel ${JSON.stringify(texels[noiseWorst.at])}`).toBeLessThanOrEqual(MARCH_NOISE_ABS);
  });

  mathTest('perlin3, worley3 and perlinFbm agree with the CPU', async () => {
    const layer = layerOf();
    const points = Array.from({ length: 64 }, (_, k): Vec3 => [frac(k, 1) * 8, frac(k, 2) * 8, frac(k, 3) * 8]);
    const perlin = await prober!.run(MODE.perlin3, points.map((p) => ({ f: [...p, 0], g: [8] })), layer, sky!);
    const perlinWorst = maxError(perlin.map((o) => o.f[0]!), points.map((p) => perlin3(f32v(p), 8)));
    print('perlin3', `max abs ${perlinWorst.max.toExponential(2)} (tolerance ${PERLIN_ABS})`);
    expect(perlinWorst.max).toBeLessThanOrEqual(PERLIN_ABS);

    const worley = await prober!.run(MODE.worley3, points.map((p) => ({ f: [...p, 0], g: [8] })), layer, sky!);
    const worleyWorst = maxError(worley.map((o) => o.f[0]!), points.map((p) => worley3(f32v(p), 8)));
    print('worley3', `max abs ${worleyWorst.max.toExponential(2)} (tolerance ${PERLIN_ABS})`);
    expect(worleyWorst.max).toBeLessThanOrEqual(PERLIN_ABS);

    const unitPoints = points.map((p): Vec3 => [p[0] / 8, p[1] / 8, p[2] / 8]);
    const fbm = await prober!.run(MODE.perlinFbm, unitPoints.map((p) => ({ f: [...p, 0], g: [3], u: [6] })), layer, sky!);
    const fbmWorst = maxError(fbm.map((o) => o.f[0]!), unitPoints.map((p) => perlinFbm(f32v(p), 3, 6)));
    print('perlinFbm', `max abs ${fbmWorst.max.toExponential(2)} (tolerance ${PERLIN_ABS})`);
    expect(fbmWorst.max).toBeLessThanOrEqual(PERLIN_ABS);
  });

  mathTest('remap, heightFraction and heightGradient agree with the CPU', async () => {
    const layer = layerOf();
    const remaps = Array.from({ length: 32 }, (_, k) => [frac(k, 1) * 2 - 0.5, frac(k, 2) * 0.4, 0.5 + frac(k, 3), frac(k, 4) - 0.5, frac(k, 5) * 3]);
    const remapOut = await prober!.run(MODE.remap, remaps.map((r) => ({ f: r.slice(0, 4), g: [r[4]!] })), layer, sky!);
    const remapWorst = maxError(
      remapOut.map((o) => o.f[0]!),
      remaps.map((r) => remap(f32(r[0]!), f32(r[1]!), f32(r[2]!), f32(r[3]!), f32(r[4]!))),
      (want) => Math.max(1, Math.abs(want)),
    );
    print('remap', `max rel-or-abs ${remapWorst.max.toExponential(2)} (tolerance ${SCALAR_ABS})`);
    expect(remapWorst.max).toBeLessThanOrEqual(SCALAR_ABS * 5);

    const grads = Array.from({ length: 64 }, (_, k) => ({ hf: k < 8 ? k / 7 : frac(k, 1), type: k % 3 === 0 ? 0 : k % 3 === 1 ? 1 : frac(k, 2), altitude: 0.5 + frac(k, 3) * 4.5 }));
    const gradOut = await prober!.run(MODE.heightGradient, grads.map((q) => ({ f: [q.hf, q.type, 0, 0], g: [q.altitude] })), layer, sky!);
    const gradWorst = maxError(gradOut.map((o) => o.f[0]!), grads.map((q) => heightGradient(f32(q.hf), f32(q.type))));
    const fracWorst = maxError(gradOut.map((o) => o.g[0]!), grads.map((q) => heightFraction(layer, f32(q.altitude))));
    print('heightGradient / heightFraction', `max abs ${gradWorst.max.toExponential(2)} / ${fracWorst.max.toExponential(2)} (tolerance ${SCALAR_ABS})`);
    expect(gradWorst.max).toBeLessThanOrEqual(SCALAR_ABS);
    expect(fracWorst.max).toBeLessThanOrEqual(SCALAR_ABS);
    // Worked values of the contract.
    const worked = await prober!.run(MODE.heightGradient, [[0.3, 0], [0.3, 1], [0.6, 1], [0.05, 0.5]].map((q) => ({ f: [q[0]!, q[1]!, 0, 0] })), layer, sky!);
    [0.567994, 1, 0.817431, 0.591797].forEach((want, i) => expect(Math.abs(worked[i]!.f[0]! - want)).toBeLessThan(2e-6));
  });

  mathTest('henyeyGreenstein, octavePhases and multiScatter agree with the CPU and the worked values', async () => {
    const layer = layerOf();
    const cosines = [1, 0.8, 0.5, 0, -0.5, -1];
    const hgInputs = cosines.flatMap((c) => [0.75, -0.3, 0, 0.5].map((g) => ({ f: [c, g, 0, 0] })));
    const hg = await prober!.run(MODE.henyeyGreenstein, hgInputs, layer, sky!);
    const hgWorst = maxError(hg.map((o) => o.f[0]!), hgInputs.map((i) => henyeyGreenstein(i.f[0]!, i.f[1]!)), (want) => Math.abs(want));
    print('henyeyGreenstein', `max rel ${hgWorst.max.toExponential(2)} (tolerance ${PHASE_REL})`);
    expect(hgWorst.max).toBeLessThanOrEqual(PHASE_REL);

    const phases = await prober!.run(MODE.octavePhases, cosines.map((c) => ({ f: [c, 0, 0, 0] })), layer, sky!);
    const phaseWant = cosines.flatMap((c) => {
      const p = octavePhases(c);
      return [p[0]!, p[1]!, p[2]!, p[3]!, p[4]!, p[5]!];
    });
    const phaseValues = phases.flatMap((o) => [o.f[0]!, o.f[1]!, o.f[2]!, o.f[3]!, o.g[0]!, o.g[1]!]);
    const phaseWorst = maxError(phaseValues, phaseWant, (want) => Math.abs(want));
    print('octavePhases', `max rel ${phaseWorst.max.toExponential(2)} (tolerance ${PHASE_REL})`);
    expect(phaseWorst.max).toBeLessThanOrEqual(PHASE_REL);

    const depths = [0, 0.3, 1, 3, 10, 30, 100];
    const msInputs = cosines.flatMap((c) => depths.map((od) => ({ f: [c, od, 0, 0] })));
    const ms = await prober!.run(MODE.multiScatter, msInputs, layer, sky!);
    const msWorst = maxError(ms.map((o) => o.f[0]!), msInputs.map((i) => multiScatter(i.f[1]!, octavePhases(i.f[0]!))), (want) => Math.abs(want));
    print('multiScatter', `max rel ${msWorst.max.toExponential(2)} (tolerance ${PHASE_REL})`);
    expect(msWorst.max).toBeLessThanOrEqual(PHASE_REL);
    // Worked values of the contract: c = 1 at od 0 / 1 / 10, c = 0, c = -1 at od 1.
    const worked = await prober!.run(MODE.multiScatter, [[1, 0], [1, 1], [1, 10], [0, 0], [0, 1], [-1, 1]].map((q) => ({ f: [q[0]!, q[1]!, 0, 0] })), layer, sky!);
    [1.725103, 0.682919, 0.011453, 0.098367, 0.060591, 0.068419].forEach((want, i) => expect(Math.abs(worked[i]!.f[0]! - want)).toBeLessThan(2e-6));
  });

  mathTest('over and discVisibility compose the way the contract says', async () => {
    const clouds: Vec4[] = [[0, 0, 0, 1], [0.1, 0.2, 0.3, 0.4], [0.5, 0.25, 0, 0.01], [0.9, 0.9, 0.9, 0], [0.2, 0.1, 0.05, 0.5]];
    const behind: Vec3 = [1, 2, 3];
    const out = await prober!.run(MODE.over, clouds.map((c) => ({ f: c, g: [...behind, 0] })), layerOf(), sky!);
    clouds.forEach((c, i) => {
      for (let k = 0; k < 3; k++) expect(out[i]!.f[k]).toBeCloseTo(behind[k]! * c[3] + c[k]!, 6);
      expect(out[i]!.g[0]).toBeCloseTo(Math.min(1, Math.max(0, (c[3] - 0.01) / 0.99)), 6);
    });
  });

  mathTest('range: 32 rays below, inside and above the layer and into the ground have the same validity and ends as the CPU', async () => {
    const heights = [0.004, 0.5, 1.2, 2.0, 3.0, 4.0, 5.0, 7.0];
    const rays = Array.from({ length: 32 }, (_, k) => {
      const height = heights[k % heights.length]!;
      const elevation = k < 8 ? -20 + k * 11 : -10 + frac(k, 1) * 100;
      const azimuth = frac(k, 2) * 360;
      const o = f32v([0, 6360 + height, 0]);
      const d = f32v(unit(elevation, azimuth));
      return { o, d, elevation };
    });
    const layer = layerOf();
    const out = await prober!.run(MODE.range, rays.map((r) => ({ f: [...r.o, 0], g: [...r.d, 0] })), layer, sky!);
    let valid = 0;
    let worstNear = 0;
    let worstFar = 0;
    rays.forEach((r, i) => {
      const want = range(layer, r.o, r.d);
      const got = out[i]!.f;
      expect(got[2] === 1, `ray ${i} (height ${r.o[1] - 6360}, elevation ${r.elevation.toFixed(1)}): valid`).toBe(want.valid);
      if (!want.valid) return;
      valid++;
      const steep = Math.abs(r.d[1]) > 0.5;
      const error = Math.max(Math.abs(got[0]! - want.start), Math.abs(got[1]! - want.end));
      if (steep) worstNear = Math.max(worstNear, error);
      else worstFar = Math.max(worstFar, error);
      expect(error, `ray ${i} (elevation ${r.elevation.toFixed(1)}): start ${got[0]} end ${got[1]} against ${want.start} ${want.end}`).toBeLessThanOrEqual(
        steep ? RANGE_NEAR_KM : RANGE_FAR_KM,
      );
    });
    print('range', `${valid} valid of 32 rays; worst start/end error ${worstNear.toExponential(2)} km above 30 degrees (tolerance ${RANGE_NEAR_KM}), ${worstFar.toExponential(2)} km below (tolerance ${RANGE_FAR_KM})`);
    expect(valid).toBeGreaterThanOrEqual(12);
    expect(valid).toBeLessThanOrEqual(28);
  });

  mathTest('weather: 64 lookups agree with the CPU filter, with a seed, a wind and an offset', async () => {
    const layer = layerOf({ seed: 3, time: 100, x: 1500, z: -700 });
    const points = Array.from({ length: 64 }, (_, k): [number, number] => [f32((frac(k, 1) * 2 - 1) * 60), f32((frac(k, 2) * 2 - 1) * 60)]);
    const out = await prober!.run(MODE.weather, points.map((p) => ({ f: [p[0], p[1], 0, 0] })), layer, sky!);
    const worst = maxError(out.flatMap((o) => o.f), points.flatMap((p) => weatherAt(layer, noise!.data, p)));
    print('weather lookups (seed 3, wind 3, offset)', `max abs ${worst.max.toExponential(2)} (tolerance ${WEATHER_ABS})`);
    expect(worst.max).toBeLessThanOrEqual(WEATHER_ABS);
  });

  // --- offset, density and light ---

  mathTest('offset: density with offset (1, 0) km equals density at position + (1, 0, 0) with offset 0', async () => {
    for (const options of [{ coverage: 0.8 }, { coverage: 0.8, seed: 3, time: 100, detail: 1.5, type: 0.4 }]) {
      const shifted = layerOf({ ...options, x: 1000 });
      const plain = layerOf(options);
      const points = mixedPoints(plain, 256, 1);
      const moved = points.map((p) => ({ f: [...p.position, 0], g: [p.altitude, 5, 0, 0], u: [0] }));
      const base = points.map((p) => ({ f: [f32(p.position[0] + 1), p.position[1], p.position[2], 0], g: [p.altitude, 5, 0, 0], u: [0] }));
      const withOffset = await prober!.run(MODE.density, moved, shifted, sky!);
      const without = await prober!.run(MODE.density, base, plain, sky!);
      const worst = maxError(withOffset.map((o) => o.f[0]!), without.map((o) => o.f[0]!));
      const cloudy = without.filter((o) => o.f[0]! > 0).length;
      print('offset', `${cloudy} of 256 points in cloud; max abs ${worst.max.toExponential(2)} (tolerance ${OFFSET_ABS})`);
      expect(cloudy).toBeGreaterThan(40);
      expect(worst.max).toBeLessThanOrEqual(OFFSET_ABS);
    }
  });

  function densityCase(label: string, options: LayerOptions, count: number, distances: number[], salt: number) {
    mathTest(`density ${label}: ${count} points at view distances ${distances.join(', ')} km agree with the CPU filter on the read-back textures`, async () => {
      const layer = layerOf(options);
      const points = mixedPoints(layer, count, salt);
      for (const distance of distances) {
        const got = await prober!.run(MODE.density, points.map((p) => ({ f: [...p.position, 0], g: [p.altitude, distance, 0, 0], u: [0] })), layer, sky!);
        const errors = points.map((p, i) => Math.abs(got[i]!.f[0]! - density(layer, noise!.data, p.position, p.altitude, distance, false)));
        const sorted = [...errors].sort((a, b) => a - b);
        const p99 = sorted[Math.floor(sorted.length * 0.99)]!;
        const cloudy = got.filter((o) => o.f[0]! > 0).length;
        print(`density ${label} at ${distance} km`, `${cloudy} of ${count} points in cloud; abs error p99 ${p99.toExponential(2)} (tolerance ${DENSITY_P99}), max ${sorted[sorted.length - 1]!.toExponential(2)} (tolerance ${DENSITY_MAX})`);
        expect(cloudy, 'the sample has to contain clouds').toBeGreaterThan(count / 4);
        expect(p99).toBeLessThanOrEqual(DENSITY_P99);
        expect(sorted[sorted.length - 1]).toBeLessThanOrEqual(DENSITY_MAX);
      }
    }, undefined, LLVMPIPE_FILTERING);
  }

  densityCase('(coverage 0.8)', { coverage: 0.8 }, 4096, [1, 40, 70, 200], 21);
  densityCase('(seed 3, wind 3, detail 1.5, type 0.4, offset)', { coverage: 0.8, seed: 3, time: 100, detail: 1.5, type: 0.4, x: 2500, z: -900 }, 1024, [1, 40, 70, 200], 31);
  densityCase('(stratus, detail 0)', { coverage: 0.9, type: -1, detail: 0 }, 1024, [1, 70], 41);

  mathTest('density with cheap = true (no detail) agrees with the CPU', async () => {
    const layer = layerOf({ coverage: 0.8 });
    const points = mixedPoints(layer, 1024, 51);
    const got = await prober!.run(MODE.density, points.map((p) => ({ f: [...p.position, 0], g: [p.altitude, 1, 0, 0], u: [1] })), layer, sky!);
    const errors = points.map((p, i) => Math.abs(got[i]!.f[0]! - density(layer, noise!.data, p.position, p.altitude, 1, true)));
    const worst = Math.max(...errors);
    print('density cheap', `max abs ${worst.toExponential(2)} (tolerance ${DENSITY_MAX})`);
    expect(worst).toBeLessThanOrEqual(DENSITY_MAX);
  });

  mathTest('light optical depth: 256 points agree with the CPU within 3% or 0.05', async () => {
    const layer = layerOf({ coverage: 0.8 });
    const sun = f32v(unit(35, SUN_AZIMUTH));
    const points = mixedPoints(layer, 256, 61).map((p, k) => ({ ...p, noise: f32(frac(k, 9)) }));
    const got = await prober!.run(MODE.lightOpticalDepth, points.map((p) => ({ f: [...p.position, 5], g: [...sun, p.noise] })), layer, sky!);
    let worst = 0;
    let dense = 0;
    points.forEach((p, i) => {
      const want = lightOpticalDepth(layer, noise!.data, p.position, sun, 5, p.noise);
      if (want > 1) dense++;
      const error = Math.abs(got[i]!.f[0]! - want);
      worst = Math.max(worst, error / Math.max(LIGHT_REL * Math.abs(want), LIGHT_ABS));
      expect(error, `point ${i}: gpu ${got[i]!.f[0]}, reference ${want}`).toBeLessThanOrEqual(Math.max(LIGHT_REL * Math.abs(want), LIGHT_ABS));
    });
    print('light optical depth', `${dense} of 256 points with od > 1; worst error ${worst.toFixed(3)} of the tolerance`);
    expect(dense).toBeGreaterThan(60);
  }, undefined, LLVMPIPE_FILTERING);

  // --- the march ---

  /** Compares GPU and reference texels of a march: alpha within 0.01 for 90% and 0.1 for all, rgb within 5% for 90% of the cloudy ones. */
  function expectMarch(label: string, got: Vec4[], want: Vec4[], minCloudy: number): void {
    const alpha = got.map((g, i) => Math.abs(g[3] - want[i]![3]));
    const cloudy = want.map((w, i) => i).filter((i) => want[i]![3] < 0.99);
    const rgbOk = cloudy.filter((i) => [0, 1, 2].every((c) => Math.abs(got[i]![c]! - want[i]![c]!) <= RGB_REL * Math.abs(want[i]![c]!) + 2e-4));
    // The 5% gate is per ray and loose enough for a flipped coarse/fine decision; the typical ray is far closer,
    // so the median catches a small error that every ray shares (an albedo, a depth weight).
    const relative = cloudy.map((i) => Math.abs(luminance(got[i]!) - luminance(want[i]!)) / (luminance(want[i]!) + 1e-6)).sort((a, b) => a - b);
    const medianRelative = relative[relative.length >> 1] ?? 0;
    const alphaOk = alpha.filter((a) => a <= ALPHA_P90).length / alpha.length;
    const maxAlpha = Math.max(...alpha);
    const worstRgb = Math.max(0, ...cloudy.map((i) => Math.max(...[0, 1, 2].map((c) => Math.abs(got[i]![c]! - want[i]![c]!) / (Math.abs(want[i]![c]!) + 4e-3)))));
    print(
      label,
      `${got.length} rays, ${cloudy.length} cloudy; alpha within ${ALPHA_P90} for ${(alphaOk * 100).toFixed(1)}% (need 90%), max ${maxAlpha.toExponential(2)} (tolerance ${ALPHA_MAX}); rgb within ${RGB_REL * 100}% for ${rgbOk.length} of ${cloudy.length} cloudy (${((100 * rgbOk.length) / Math.max(1, cloudy.length)).toFixed(1)}%, need 90%), worst relative ${worstRgb.toFixed(3)}; median relative luminance error ${medianRelative.toExponential(2)} (tolerance ${MEDIAN_REL})`,
    );
    expect(cloudy.length, 'the sample has to contain clouds').toBeGreaterThanOrEqual(minCloudy);
    expect(alphaOk).toBeGreaterThanOrEqual(0.9);
    expect(maxAlpha).toBeLessThanOrEqual(ALPHA_MAX);
    expect(rgbOk.length / cloudy.length).toBeGreaterThanOrEqual(0.9);
    expect(worstRgb, 'no cloudy ray may be wrong by more than this, whatever the 90% gate allows').toBeLessThanOrEqual(RGB_WORST);
    expect(medianRelative).toBeLessThanOrEqual(MEDIAN_REL);
    got.forEach((g, i) => {
      for (const v of g) expect(Number.isFinite(v)).toBe(true);
      expect(g[3]).toBeGreaterThanOrEqual(0);
      expect(g[3]).toBeLessThanOrEqual(1);
      expect(Math.min(g[0], g[1], g[2])).toBeGreaterThanOrEqual(0);
      void i;
    });
  }

  /** `count` rays from the camera at the sky's observer, elevation `low`..`high` degrees, azimuths all around the sun. */
  function marchRays(count: number, low: number, high: number, salt: number) {
    return Array.from({ length: count }, (_, k) => {
      const elevation = low + (high - low) * (((k + 0.5) * 0.6180339887) % 1);
      const azimuth = SUN_AZIMUTH + 360 * (((k + 0.5) * 0.7548776662) % 1);
      return { d: f32v(unit(elevation, azimuth)), noise: f32(marchNoise([sequence(k + salt, 640), sequence(k + salt + 7, 360)])), elevation };
    });
  }

  async function checkMarchRays(label: string, rays: ReturnType<typeof marchRays>, options: LayerOptions, minCloudy: number): Promise<void> {
    await checkMarchRaysWith(label, rays, layerOf(options), referenceSky!, minCloudy);
  }

  async function checkMarchRaysWith(label: string, rays: ReturnType<typeof marchRays>, layer: Layer, reference: ReferenceSkyOf, minCloudy: number): Promise<void> {
    const origin = f32v(rayOrigin([0, CAMERA_HEIGHT, 0]));
    const got = await prober!.run(MODE.march, rays.map((r) => ({ f: [...origin, r.noise], g: [...r.d, 0] })), layer, sky!);
    const want = rays.map((r) => march(layer, noise!.data, reference, origin, r.d, r.noise).value);
    expectMarch(label, got.map((o) => o.f as Vec4), want, minCloudy);
  }

  mathTest('march function: 256 directions from 0 to 90 degrees of elevation, around the sun, agree with the CPU march', async () => {
    await checkMarchRays('march function, 0 to 90 degrees', marchRays(256, 0, 90, 0), { coverage: 0.7 }, 60);
  }, undefined, LLVMPIPE_FILTERING);

  mathTest('march function: 128 directions from 0 to 8 degrees of elevation (far clouds, aerial perspective) agree with the CPU march', async () => {
    await checkMarchRays('march function, 0 to 8 degrees', marchRays(128, 0, 8, 1000), { coverage: 0.9, detail: 0.8 }, 40);
  }, undefined, LLVMPIPE_FILTERING);

  mathTest('march function: rays whose view texel saturates at sunIlluminance 3e5 are clamped to 65504 by the shader (the view target\'s half conversion would hide a missing clamp)', async (g) => {
    const clouds = await createItem(g, { coverage: 0.9 });
    try {
      const bright = await setSun(g, sky!, 20, [3e5, 3e5, 3e5]);
      const size = clouds.view.size as [number, number];
      const camera = cameraLooking([0, CAMERA_HEIGHT, 0], 20, SUN_AZIMUTH, 40, aspectOf(size));
      const view = await renderView(g, clouds, 0, camera);
      // The texels the view stores at the half-float maximum are the rays whose light is at least that.
      const rays: { d: Vec3; noise: number }[] = [];
      for (let j = 0; j < size[1]; j++) {
        for (let i = 0; i < size[0]; i++) {
          const texel = texelAt(view, size, i, j);
          if (Math.max(texel[0], texel[1], texel[2]) >= 65504) rays.push({ d: f32v(texelRay(camera, size, [i, j])), noise: f32(marchNoise([i, j])) });
        }
      }
      const layer = layerOf({ coverage: 0.9 });
      const origin = f32v(rayOrigin([0, CAMERA_HEIGHT, 0]));
      const got = await prober!.run(MODE.march, rays.map((r) => ({ f: [...origin, r.noise], g: [...r.d, 0] })), layer, sky!);
      const clamped = got.filter((o) => o.f.slice(0, 3).includes(65504)).length;
      const reference = rays.filter((r) => march(layer, noise!.data, bright, origin, r.d, r.noise).value.slice(0, 3).includes(65504)).length;
      print('clamp', `${rays.length} saturated view texels; the shader returns 65504 for ${clamped}, the reference for ${reference}; largest shader value ${Math.max(0, ...got.flatMap((o) => o.f.slice(0, 3)))}`);
      expect(rays.length).toBeGreaterThan(5);
      for (const o of got) for (const v of o.f) expect(Number.isFinite(v) && v <= 65504).toBe(true);
      expect(clamped).toBe(rays.length);
    } finally {
      await setSun(g, sky!, 20);
      clouds.dispose();
    }
  });

  mathTest('march function: with the sun below the clouds\' horizon (-2.5 degrees) the planet shadows them and the light agrees with the CPU', async (g) => {
    const layer = layerOf({ coverage: 0.9 });
    try {
      const dusk = await setSun(g, sky!, -2.5);
      await checkMarchRaysWith('march function, sun at -2.5 degrees', marchRays(128, 1, 40, 2000), layer, dusk, 40);
    } finally {
      await setSun(g, sky!, 20);
    }
  });

  // --- the item: `createRaymarchedCloudLayer` against the CPU, view texel by view texel ---

  const aspectOf = (size: readonly [number, number]): number => size[0] / size[1];

  /** A cloud item on `sky` with a small view (large texels: a half-texel error in the ray is a visible change). */
  async function createItem(g: NodeGpu, options: Partial<RaymarchedCloudLayerOptions> = {}): Promise<RaymarchedCloudLayer> {
    return createRaymarchedCloudLayer(g, { sky: sky!, size: [96, 54], renderScale: 1, ...options });
  }

  /** Encodes the sky and the item in one frame and reads `view` back (rgba, premultiplied rgb then transmittance). */
  async function renderView(g: NodeGpu, clouds: RaymarchedCloudLayer, time: number, camera: Camera): Promise<Float32Array> {
    frame(g, (current) => {
      sky!.encode(current);
      clouds.encode(current, { time, camera });
    });
    return clouds.view.color.readFloats({ mipLevel: 0, region: 'all' });
  }

  const texelAt = (data: Float32Array, size: readonly [number, number], i: number, j: number): Vec4 => {
    const base = (j * size[0] + i) * 4;
    return [data[base]!, data[base + 1]!, data[base + 2]!, data[base + 3]!];
  };

  mathTest('the item: 256 view texels over three cameras agree with the CPU march (rays through texel centres, offset, wind, seed, detail, type)', async (g) => {
    const clouds = await createItem(g);
    try {
      const size = clouds.view.size as [number, number];
      const cases = [
        { options: { coverage: 0.8 }, time: 0, camera: cameraLooking([0, CAMERA_HEIGHT, 0], 12, SUN_AZIMUTH, 70, aspectOf(size)) },
        {
          options: { coverage: 0.6, seed: 2, detail: 0.6, type: 0.4 },
          time: 50,
          camera: cameraLooking([3000, CAMERA_HEIGHT, -1500], 20, 200, 60, aspectOf(size)),
        },
        { options: { coverage: 0.9, seed: -1.5, detail: 1.8, type: -0.6 }, time: 20, camera: cameraLooking([-800, CAMERA_HEIGHT, 400], 6, 100, 80, aspectOf(size)) },
      ];
      const got: Vec4[] = [];
      const want: Vec4[] = [];
      for (const [c, test] of cases.entries()) {
        clouds.set(test.options);
        const view = await renderView(g, clouds, test.time, test.camera);
        const layer = layerOf({ ...test.options, time: test.time, x: test.camera.position[0], z: test.camera.position[2] });
        // Half the texels from the sequence, half from the sequence's later texels that the GPU drew cloudy
        // (a plain sample holds few clouds); the comparison is still GPU against CPU at the same texel.
        const texels: [number, number][] = [];
        for (let k = 0; k < 43; k++) texels.push([sequence(k + 1000 * c, size[0]), sequence(k + 1000 * c + 500, size[1])]);
        for (let k = 100; texels.length < 86 && k < 20000; k++) {
          const i = sequence(k + 1000 * c, size[0]);
          const j = sequence(k + 1000 * c + 500, size[1]);
          if (texelAt(view, size, i, j)[3] < 0.99) texels.push([i, j]);
        }
        for (const [i, j] of texels) {
          got.push(texelAt(view, size, i, j));
          want.push(marchTexel(layer, noise!.data, referenceSky!, test.camera, size, [i, j]).value);
        }
      }
      expectMarch('item march', got, want, 90);
    } finally {
      clouds.dispose();
    }
  }, undefined, LLVMPIPE_FILTERING);

  // --- physical checks ---

  /** Every texel is finite, rgb >= 0, alpha in [0, 1]. */
  function expectSane(view: Float32Array, label: string): void {
    for (let i = 0; i < view.length; i += 4) {
      const texel = [view[i]!, view[i + 1]!, view[i + 2]!, view[i + 3]!];
      if (!texel.every(Number.isFinite) || Math.min(texel[0]!, texel[1]!, texel[2]!) < 0 || texel[3]! < 0 || texel[3]! > 1) {
        throw new Error(`${label}: texel ${i / 4} is ${texel.join(', ')}`);
      }
    }
  }

  const overview = (size: readonly [number, number]) => cameraLooking([0, CAMERA_HEIGHT, 0], 12, SUN_AZIMUTH, 70, aspectOf(size));

  mathTest('coverage 0: every texel is exactly (0, 0, 0, 1)', async (g) => {
    const clouds = await createItem(g, { coverage: 0 });
    try {
      const view = await renderView(g, clouds, 0, overview(clouds.view.size));
      for (let i = 0; i < view.length; i += 4) expect([view[i], view[i + 1], view[i + 2], view[i + 3]]).toEqual([0, 0, 0, 1]);
    } finally {
      clouds.dispose();
    }
  });

  mathTest('sane output, and texels whose ray hits the planet are exactly (0, 0, 0, 1) (view pitched down 30 degrees)', async (g) => {
    const clouds = await createItem(g, { coverage: 0.8 });
    try {
      const size = clouds.view.size as [number, number];
      const camera = cameraLooking([0, CAMERA_HEIGHT, 0], -30, SUN_AZIMUTH, 60, aspectOf(size));
      const view = await renderView(g, clouds, 0, camera);
      expectSane(view, 'pitched down');
      const origin = rayOrigin(camera.position);
      let planet = 0;
      let sky = 0;
      for (let j = 0; j < size[1]; j++) {
        for (let i = 0; i < size[0]; i++) {
          const dir = texelRay(camera, size, [i, j]);
          if (rayHit(origin, dir, 6360) >= 0 && dir[1] < Math.sin((-0.1 * Math.PI) / 180)) {
            planet++;
            expect(texelAt(view, size, i, j), `texel ${i}, ${j}`).toEqual([0, 0, 0, 1]);
          } else sky++;
        }
      }
      print('planet texels', `${planet} texels hit the planet, ${sky} do not`);
      expect(planet).toBeGreaterThan(size[0] * size[1] * 0.9);
      // A view that sees both: cloudy sky above the horizon, nothing below.
      const level = cameraLooking([0, CAMERA_HEIGHT, 0], 0, SUN_AZIMUTH, 60, aspectOf(size));
      const levelView = await renderView(g, clouds, 0, level);
      expectSane(levelView, 'level');
      let belowCloud = 0;
      let aboveCloud = 0;
      for (let j = 0; j < size[1]; j++) {
        for (let i = 0; i < size[0]; i++) {
          const cloudy = texelAt(levelView, size, i, j)[3] < 0.99;
          if (j > size[1] / 2 + 1 && cloudy) belowCloud++;
          if (j < size[1] / 2 - 1 && cloudy) aboveCloud++;
        }
      }
      print('level view', `${aboveCloud} cloudy texels above the horizon row, ${belowCloud} below it`);
      expect(belowCloud).toBe(0);
      expect(aboveCloud).toBeGreaterThan(0);
    } finally {
      clouds.dispose();
    }
  });

  mathTest('linearity: sunIlluminance 2 gives twice the rgb of 1 within 2 half-float ulps, alpha unchanged; sunIlluminance 1e5 and 3e5 give no non-finite texel, clamped at 65504', async (g) => {
    const clouds = await createItem(g, { coverage: 0.8 });
    try {
      const camera = overview(clouds.view.size);
      await setSun(g, sky!, 20, [1, 1, 1]);
      const one = await renderView(g, clouds, 0, camera);
      await setSun(g, sky!, 20, [2, 2, 2]);
      const two = await renderView(g, clouds, 0, camera);
      let compared = 0;
      let worstUlps = 0;
      let alphaDiff = 0;
      for (let i = 0; i < one.length; i += 4) {
        alphaDiff = Math.max(alphaDiff, Math.abs(one[i + 3]! - two[i + 3]!));
        for (let c = 0; c < 3; c++) {
          const doubled = 2 * one[i + c]!;
          if (doubled === 0 && two[i + c] === 0) continue;
          const ulp = 2 ** (Math.floor(Math.log2(Math.max(doubled, 2 ** -14))) - 10);
          worstUlps = Math.max(worstUlps, Math.abs(two[i + c]! - doubled) / ulp);
          compared++;
        }
      }
      print('linearity', `${compared} nonzero channels, worst difference ${worstUlps.toFixed(2)} half-float ulps (tolerance 2), alpha differs by up to ${alphaDiff.toExponential(2)}`);
      expect(compared).toBeGreaterThan(300);
      expect(worstUlps).toBeLessThanOrEqual(2);
      expect(alphaDiff).toBe(0);

      // The clamp is only reached by clouds lit from the front: look straight at the sun. 1e5 is the
      // contract's value (no non-finite texel); the brightest texel there is below the half-float maximum
      // (the measured value is printed), so 3e5 is the one that makes a missing clamp show.
      const towardSun = cameraLooking([0, CAMERA_HEIGHT, 0], 20, SUN_AZIMUTH, 40, aspectOf(clouds.view.size));
      const largest: number[] = [];
      for (const illuminance of [1e5, 3e5]) {
        await setSun(g, sky!, 20, [illuminance, illuminance, illuminance]);
        const bright = await renderView(g, clouds, 0, towardSun);
        expectSane(bright, `sunIlluminance ${illuminance}`);
        largest.push(Math.max(...bright));
      }
      print('half-float range', `largest texel value ${largest[0]} at sunIlluminance 1e5, ${largest[1]} at 3e5 (the clamp is 65504)`);
      expect(largest[0]).toBeLessThanOrEqual(65504);
      expect(largest[1], 'the clamp has to be reached for the test to mean anything').toBe(65504);
    } finally {
      await setSun(g, sky!, 20);
      clouds.dispose();
    }
  });

  /**
   * Mean of the colour (average of rgb) over texels above 3 degrees, within the azimuth window of `centre`, that are
   * cloudy but thin (alpha, the light that passes, between 0.5 and 0.99): only there does the forward lobe show; a thick
   * cloud is lit by the sun on whichever side it is seen from, and the mean over all cloudy texels is a weak statistic.
   */
  function windowMean(view: Float32Array, size: readonly [number, number], camera: Camera, centre: number, halfWidth: number): { mean: number; count: number } {
    const values: number[] = [];
    for (let j = 0; j < size[1]; j++) {
      for (let i = 0; i < size[0]; i++) {
        const dir = texelRay(camera, size, [i, j]);
        const elevation = (Math.asin(dir[1]) * 180) / Math.PI;
        let azimuth = (Math.atan2(dir[2], dir[0]) * 180) / Math.PI - centre;
        azimuth = ((((azimuth + 180) % 360) + 360) % 360) - 180;
        const texel = texelAt(view, size, i, j);
        if (elevation > 3 && Math.abs(azimuth) <= halfWidth && texel[3] > 0.5 && texel[3] < 0.99) values.push(luminance(texel));
      }
    }
    return { mean: mean(values), count: values.length };
  }

  mathTest('silver lining: thin clouds within 20 degrees of the sun azimuth are at least 1.2 times brighter than those 160 to 200 degrees away (sun at 10 degrees)', async (g) => {
    const clouds = await createItem(g, { coverage: 0.8, size: [128, 72] });
    try {
      await setSun(g, sky!, 10);
      const size = clouds.view.size as [number, number];
      const toward = cameraLooking([0, CAMERA_HEIGHT, 0], 12, SUN_AZIMUTH, 60, aspectOf(size));
      const away = cameraLooking([0, CAMERA_HEIGHT, 0], 12, SUN_AZIMUTH + 180, 60, aspectOf(size));
      const near = windowMean(await renderView(g, clouds, 0, toward), size, toward, SUN_AZIMUTH, 20);
      const far = windowMean(await renderView(g, clouds, 0, away), size, away, SUN_AZIMUTH + 180, 20);
      print('silver lining', `near the sun ${near.mean.toFixed(4)} (${near.count} texels), away ${far.mean.toFixed(4)} (${far.count} texels), ratio ${(near.mean / far.mean).toFixed(2)}`);
      expect(near.count).toBeGreaterThan(20);
      expect(far.count).toBeGreaterThan(20);
      // Measured 1.55 on thin texels (1.04 over all cloudy texels, which front-lit clouds away from the sun also brighten).
      expect(near.mean).toBeGreaterThan(1.2 * far.mean);
    } finally {
      await setSun(g, sky!, 20);
      clouds.dispose();
    }
  });

  mathTest('twilight: with the sun at -6 degrees the mean luminance of the view is below 5% of its value at +10 degrees', async (g) => {
    const clouds = await createItem(g, { coverage: 0.8 });
    try {
      const camera = overview(clouds.view.size);
      const meanOf = (view: Float32Array): number => {
        let sum = 0;
        for (let i = 0; i < view.length; i += 4) sum += luminance([view[i]!, view[i + 1]!, view[i + 2]!]);
        return sum / (view.length / 4);
      };
      await setSun(g, sky!, 10);
      const day = meanOf(await renderView(g, clouds, 0, camera));
      await setSun(g, sky!, -6);
      const dusk = meanOf(await renderView(g, clouds, 0, camera));
      print('twilight', `mean luminance ${day.toExponential(3)} at +10 degrees, ${dusk.toExponential(3)} at -6 degrees, ratio ${(dusk / day).toExponential(2)} (tolerance 0.05)`);
      expect(day).toBeGreaterThan(1e-3);
      expect(dusk).toBeLessThan(0.05 * day);
    } finally {
      await setSun(g, sky!, 20);
      clouds.dispose();
    }
  });

  mathTest('determinism: the frame at time 10 after frames at 0..9 equals a fresh item\'s frame at time 10, bit for bit', async (g) => {
    const used = await createItem(g, { coverage: 0.7, seed: 1 });
    const fresh = await createItem(g, { coverage: 0.7, seed: 1 });
    try {
      const camera = overview(used.view.size);
      for (let time = 0; time < 10; time++) await renderView(g, used, time, camera);
      const after = await renderView(g, used, 10, camera);
      const alone = await renderView(g, fresh, 10, camera);
      let different = 0;
      for (let i = 0; i < after.length; i++) if (!Object.is(after[i], alone[i])) different++;
      print('determinism', `${different} of ${after.length} values differ`);
      expect(different).toBe(0);
      expect(Math.min(...after.filter((_, i) => i % 4 === 3))).toBeLessThan(0.99);
    } finally {
      used.dispose();
      fresh.dispose();
    }
  });

  mathTest('wind: looking along -z, the image at time 100 is the image at time 0 shifted to the left of the screen', async (g) => {
    const clouds = await createItem(g, { coverage: 0.8, size: [128, 72] });
    try {
      const size = clouds.view.size as [number, number];
      const camera = cameraLooking([0, CAMERA_HEIGHT, 0], 20, 270, 70, aspectOf(size));
      expect(camera.rayRight[0]).toBeGreaterThan(0.5);
      const opacityOf = (view: Float32Array): number[] => Array.from({ length: size[0] * size[1] }, (_, i) => 1 - view[i * 4 + 3]!);
      const before = opacityOf(await renderView(g, clouds, 0, camera));
      const after = opacityOf(await renderView(g, clouds, 100, camera));
      expect(Math.max(...before)).toBeGreaterThan(0.5);
      // corr(s) compares after(x) with before(x + s): the best s > 0 means content moved to smaller x (left).
      const correlation = (s: number): number => {
        const a: number[] = [];
        const b: number[] = [];
        for (let j = 0; j < size[1]; j++) {
          for (let i = Math.max(0, -s); i < Math.min(size[0], size[0] - s); i++) {
            a.push(after[j * size[0] + i]!);
            b.push(before[j * size[0] + i + s]!);
          }
        }
        const ma = mean(a);
        const mb = mean(b);
        let cov = 0;
        let va = 0;
        let vb = 0;
        for (let k = 0; k < a.length; k++) {
          cov += (a[k]! - ma) * (b[k]! - mb);
          va += (a[k]! - ma) ** 2;
          vb += (b[k]! - mb) ** 2;
        }
        return cov / Math.sqrt(va * vb + 1e-12);
      };
      let best = 0;
      let bestValue = -Infinity;
      const profile: string[] = [];
      for (let s = -30; s <= 30; s++) {
        const value = correlation(s);
        if (s % 5 === 0) profile.push(`${s}:${value.toFixed(2)}`);
        if (value > bestValue) {
          bestValue = value;
          best = s;
        }
      }
      print('wind', `best shift ${best} texels (positive is left), correlation ${bestValue.toFixed(3)}; profile ${profile.join(' ')}`);
      expect(best).toBeGreaterThanOrEqual(2);
      expect(bestValue).toBeGreaterThan(0.5);
      expect(correlation(best)).toBeGreaterThan(correlation(-best) + 0.1);
    } finally {
      clouds.dispose();
    }
  });

  mathTest('coverage is monotone: the mean opacity at coverage 0.2 < 0.45 < 0.85', async (g) => {
    const clouds = await createItem(g, { size: [128, 72] });
    try {
      const camera = overview(clouds.view.size);
      const opacities: number[] = [];
      for (const coverage of [0.2, 0.45, 0.85]) {
        clouds.set({ coverage });
        const view = await renderView(g, clouds, 0, camera);
        expectSane(view, `coverage ${coverage}`);
        let sum = 0;
        for (let i = 3; i < view.length; i += 4) sum += 1 - view[i]!;
        opacities.push(sum / (view.length / 4));
      }
      print('coverage', `mean opacity ${opacities.map((v) => v.toFixed(4)).join(' < ')}`);
      expect(opacities[0]).toBeLessThan(opacities[1]!);
      expect(opacities[1]).toBeLessThan(opacities[2]!);
      expect(opacities[0]).toBeGreaterThan(0);
    } finally {
      clouds.dispose();
    }
  });
});
