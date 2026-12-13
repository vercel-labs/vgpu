/**
 * Tests of the `sky-view-lut` item on the native adapter. The three tables and the exported WGSL
 * functions (run through `sample-probe.wgsl`) are compared with `reference.ts`, a CPU reference written
 * from sections 3 and 5 of the contract and not from the WGSL, and the physical checks of contract
 * section 6 run on the GPU output. The first `describe` needs no adapter: it checks the reference
 * against the worked values of the contract. The rest is skipped with a message when no native adapter
 * can be acquired.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import {
  DEFAULT_MEDIUM,
  ambientDirections,
  mediumAt,
  mediumTablesOf,
  miePhase,
  rayleighPhase,
  referenceSky,
  normalize,
  skyAmbient,
  skyHorizonBlend,
  skyLuminance,
  skySunDisc,
  skySunLight,
  skyTransmittance,
  toHalf,
  transmittanceIntegral,
  transmittanceTexel,
  type ReferenceMedium,
  type ReferenceOptions,
  type ReferenceSky,
  type Vec3,
} from './reference';
import probeShader from './sample-probe.wgsl';
import { createSkyViewLut, skyViewLutUniform, type SkyViewLut } from './sky-view-lut';

type NodeGpu = Awaited<ReturnType<typeof init>>;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const f32 = (v: number[]): Vec3 => [Math.fround(v[0]!), Math.fround(v[1]!), Math.fround(v[2]!)];
const luminanceY = (c: ArrayLike<number>): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** Unit vector at `elevation` degrees above the horizon and `azimuth` degrees from +x towards +z. */
function unit(elevation: number, azimuth: number): Vec3 {
  const e = rad(elevation);
  const a = rad(azimuth);
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}

// --- the reference against the worked values of the contract (no adapter needed) ---

describe('reference.ts against the contract', () => {
  const analytic = (): Vec3 => {
    const tauRayleigh = DEFAULT_MEDIUM.rayleighScattering.map((s) => s * 8 * (1 - Math.exp(-12.5)));
    const tauMie = (0.003996 + 0.0044) * 1.2 * (1 - Math.exp(-83.3));
    const tauOzone = DEFAULT_MEDIUM.ozoneAbsorption.map((s) => s * 15);
    return [0, 1, 2].map((c) => Math.exp(-(tauRayleigh[c]! + tauMie + tauOzone[c]!))) as Vec3;
  };

  it('has the analytic transmittance straight up from the ground, 0.9359, 0.8635, 0.7587', () => {
    const want = analytic();
    expect(want[0]).toBeCloseTo(0.9359, 4);
    expect(want[1]).toBeCloseTo(0.8635, 4);
    expect(want[2]).toBeCloseTo(0.7587, 4);
    const got = transmittanceIntegral(DEFAULT_MEDIUM, 6360, 1);
    for (let c = 0; c < 3; c++) expect(Math.abs(got[c]! / want[c]! - 1)).toBeLessThan(5e-3);
  });

  it('has the first texel and the zenith sun disc of the contract', () => {
    const sky = referenceSky({ sunDirection: [0, 1, 0], altitude: 0 });
    const first = sky.transmittance.data.slice(0, 3);
    [0.9364, 0.8628, 0.7567].forEach((value, c) => expect(Math.abs(first[c]! - value)).toBeLessThan(2e-4));
    const disc = skySunDisc(sky, [0, 1, 0]);
    [13779, 12696, 11134].forEach((value, c) => expect(Math.abs(disc[c]! / value - 1)).toBeLessThan(2e-3));
    const solidAngle = 2 * Math.PI * (1 - Math.cos(0.004651));
    expect(solidAngle).toBeCloseTo(6.796e-5, 8);
    const want = analytic();
    [13772, 12706, 11164].forEach((value, c) => expect(Math.abs(want[c]! / solidAngle / value - 1)).toBeLessThan(1e-3));
  });

  it('has the medium of the contract at the ground, at the ozone centre and above its layer', () => {
    const ground = mediumAt(DEFAULT_MEDIUM, 0);
    expect(ground.scattering[0]).toBeCloseTo(0.005802 + 0.003996, 9);
    expect(ground.extinction[0]).toBeCloseTo(0.005802 + 0.003996 + 0.0044 + 0.00065 * 0, 9);
    const centre = mediumAt(DEFAULT_MEDIUM, 25);
    const ozoneOnly = centre.extinction[2]! - centre.scattering[2]! - 0.0044 * Math.exp(-25 / 1.2);
    expect(ozoneOnly).toBeCloseTo(0.000085, 9);
    const above = mediumAt(DEFAULT_MEDIUM, 41);
    expect(above.extinction[2]! - above.scattering[2]! - 0.0044 * Math.exp(-41 / 1.2)).toBeCloseTo(0, 12);
  });

  it('has phase functions that integrate to one over the sphere and peak towards the sun', () => {
    const steps = 20000;
    let rayleigh = 0;
    let mie = 0;
    for (let i = 0; i < steps; i++) {
      const c = -1 + (2 * (i + 0.5)) / steps;
      rayleigh += rayleighPhase(c) * (2 * Math.PI * 2) / steps;
      mie += miePhase(0.8, c) * (2 * Math.PI * 2) / steps;
    }
    expect(rayleigh).toBeCloseTo(1, 3);
    expect(mie).toBeCloseTo(1, 2);
    expect(miePhase(0.8, 1)).toBeGreaterThan(miePhase(0.8, -1) * 50);
  });

  it('has a horizon blend that keeps the surface at 0, takes half the sky at one half distance and 15/16 at four', () => {
    const sky = referenceSky({ sunDirection: unit(10, 40) });
    const surface: Vec3 = [4, 2, 1];
    const direction = f32(unit(-1, 40));
    const horizon = skyLuminance(sky, f32(normalize([direction[0], 0.003, direction[2]])));
    expect(skyHorizonBlend(sky, surface, direction, 0, 2500)).toEqual(surface);
    expect(skyHorizonBlend(sky, surface, direction, -5, 2500)).toEqual(surface);
    expect(skyHorizonBlend(sky, surface, direction, 100, 0)).toEqual(surface);
    expect(skyHorizonBlend(sky, surface, direction, 100, -2500)).toEqual(surface);
    const half = skyHorizonBlend(sky, surface, direction, 2500, 2500);
    const sixteenth = skyHorizonBlend(sky, surface, direction, 10000, 2500);
    for (let c = 0; c < 3; c++) {
      expect(half[c]).toBeCloseTo((surface[c]! + horizon[c]!) / 2, 12);
      expect(sixteenth[c]).toBeCloseTo(surface[c]! / 16 + (horizon[c]! * 15) / 16, 12);
    }
    // The sky is brighter towards the sun's azimuth than away from it, so the sign of the direction shows.
    const away = skyHorizonBlend(sky, surface, f32(unit(-1, 220)), 1e9, 2500);
    expect(away[2]).toBeLessThan(skyHorizonBlend(sky, surface, direction, 1e9, 2500)[2]);
  });

  it('has a horizon blend that is finite without a horizontal direction, and uses the sun\'s azimuth then', () => {
    const sky = referenceSky({ sunDirection: unit(10, 40) });
    const surface: Vec3 = [4, 2, 1];
    const towardsSun = skyHorizonBlend(sky, surface, unit(0, 40), 5000, 2500);
    for (const direction of [[0, -1, 0], [0, 1, 0]] as Vec3[]) {
      const got = skyHorizonBlend(sky, surface, direction, 5000, 2500);
      got.forEach((value, c) => expect(value).toBeCloseTo(towardsSun[c]!, 9));
    }
    const straightUp = referenceSky({ sunDirection: [0, 1, 0] });
    const plusX = skyHorizonBlend(straightUp, surface, [1, 0, 0], 5000, 2500);
    skyHorizonBlend(straightUp, surface, [0, -1, 0], 5000, 2500).forEach((value, c) => expect(value).toBeCloseTo(plusX[c]!, 9));
  });

  it('rounds to half floats', () => {
    expect(toHalf(1 / 3)).toBe(0.333251953125);
    expect(toHalf(1)).toBe(1);
    expect(toHalf(2049)).toBe(2048);
    expect(toHalf(2051)).toBe(2052);
    expect(toHalf(65519)).toBe(65504);
    expect(toHalf(1e-8)).toBe(0);
    expect(toHalf(0.3)).toBe(0.300048828125);
    expect(toHalf(-0.3)).toBe(-0.300048828125);
  });

  it('maps the first and last texel of the transmittance table to the vertical and grazing rays', () => {
    const first = transmittanceTexel(DEFAULT_MEDIUM, 0, 0);
    expect(first.mu).toBeGreaterThan(0.97);
    expect(first.r - 6360).toBeLessThan(0.5);
    const grazing = transmittanceTexel(DEFAULT_MEDIUM, 255, 0);
    expect(Math.abs(grazing.mu)).toBeLessThan(0.05);
  });

  it('has a sky that is physically plausible: blue overhead, red at sunset, dark at night, shadowed below', () => {
    const noon = referenceSky({ sunDirection: unit(60, 40) });
    const zenith = skyLuminance(noon, [0, 1, 0]);
    expect(zenith[2] / zenith[0]).toBeGreaterThan(2);
    const sunset = referenceSky({ sunDirection: unit(2, 40) });
    const toSun = skyLuminance(sunset, f32(unit(5, 40)));
    expect(toSun[0] / toSun[2]).toBeGreaterThan(1);
    const night = referenceSky({ sunDirection: unit(-18, 40) });
    expect(luminanceY(skyLuminance(night, [0, 1, 0])) / luminanceY(zenith)).toBeLessThan(1e-3);
    const dusk = referenceSky({ sunDirection: unit(-3, 40) });
    expect(luminanceY(skyLuminance(dusk, f32(unit(10, 40))))).toBeGreaterThan(luminanceY(skyLuminance(dusk, f32(unit(10, 220)))));
    expect(skySunLight(dusk)).toEqual([0, 0, 0]);
    expect(ambientDirections(noon)).toHaveLength(5);
    expect(skyAmbient(noon)[2]).toBeGreaterThan(skyAmbient(noon)[0]);
  });
});

// --- the GPU tests ---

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
function mathTest(name: string, body: (g: NodeGpu) => Promise<void>, timeout = 120_000): void {
  mathTests++;
  it(
    name,
    async (context) => {
      if (!gpu && process.env.VGPU_DOCKER_TEST) {
        // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
        throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
      }
      if (!gpu) {
        context.skip(
          `native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the ${mathTests} GPU maths tests of this file (tables, sky view, sun, ambient, physical checks, linearity) were skipped, not run`,
        );
      }
      await body(gpu!);
    },
    timeout,
  );
}

// Tolerances. Every table texel is a half float (relative rounding 2^-11), the GPU builds it in f32 and
// the lookups interpolate half texels in reduced precision. Each tolerance is a multiple of the largest
// error measured (printed by the tests as "measured").
interface Tolerance {
  rel: number;
  abs: number;
}
/** A transmittance texel against the CPU value at the texel's own (r, mu). */
const TRANSMITTANCE_TEXEL: Tolerance = { rel: 2e-3, abs: 2e-6 };
/** The transmittance read through the item's own lookup, against the analytic value of the contract. */
const WORKED_VALUE_REL = 5e-3;
const MULTI_SCATTER: Tolerance = { rel: 5e-3, abs: 1e-5 };
const SKY_VIEW_TEXEL: Tolerance = { rel: 5e-3, abs: 1e-5 };
const LUMINANCE: Tolerance = { rel: 8e-3, abs: 1e-5 };
const SUN_DISC: Tolerance = { rel: 4e-3, abs: 1e-3 };
const SUN_LIGHT: Tolerance = { rel: 5e-3, abs: 1e-5 };
/** Three times the sky against the sky of illuminance 3: the same table values scaled, so only half-float rounding differs. */
const LINEARITY: Tolerance = { rel: 5e-3, abs: 4e-7 };
const AMBIENT: Tolerance = { rel: 8e-3, abs: 1e-5 };

interface Comparison {
  /** Largest |gpu - reference| over |reference| * rel + abs; 1 or less passes. */
  worst: number;
  maxAbs: number;
  /** Largest relative error among the values above 1e-4. */
  maxRel: number;
  at: string;
}

function compare(got: ArrayLike<number>, want: ArrayLike<number>, tolerance: Tolerance, describeAt: (index: number) => string = String): Comparison {
  expect(got.length).toBe(want.length);
  const result: Comparison = { worst: 0, maxAbs: 0, maxRel: 0, at: '' };
  for (let i = 0; i < want.length; i++) {
    const error = Math.abs(got[i]! - want[i]!);
    if (!(error <= Infinity)) {
      result.worst = Infinity;
      result.at = describeAt(i);
      continue;
    }
    const ratio = error / (Math.abs(want[i]!) * tolerance.rel + tolerance.abs);
    if (ratio > result.worst) {
      result.worst = ratio;
      result.at = `${describeAt(i)}: gpu ${got[i]}, reference ${want[i]}`;
    }
    result.maxAbs = Math.max(result.maxAbs, error);
    if (Math.abs(want[i]!) > 1e-4) result.maxRel = Math.max(result.maxRel, error / Math.abs(want[i]!));
  }
  return result;
}

/** Asserts `got` is within `tolerance` of `want` and prints the measured error. */
function expectClose(label: string, got: ArrayLike<number>, want: ArrayLike<number>, tolerance: Tolerance, describeAt?: (index: number) => string): void {
  const result = compare(got, want, tolerance, describeAt);
  console.log(`measured ${label}: max abs ${result.maxAbs.toExponential(2)}, max rel ${result.maxRel.toExponential(2)}, ${result.worst.toFixed(2)} of tolerance (rel ${tolerance.rel}, abs ${tolerance.abs})`);
  expect(result.worst, `${label}: worst value ${result.at}`).toBeLessThanOrEqual(1);
}

const flatten = (rows: ArrayLike<number>[]): number[] => rows.flatMap((row) => [row[0]!, row[1]!, row[2]!]);

// --- running the item and the probe ---

/** Encodes the item in a frame of its own, submits it and waits for the GPU. */
async function encodeSky(g: NodeGpu, sky: SkyViewLut): Promise<void> {
  frame(g, (current) => sky.encode(current));
  await g.settled();
}

interface BlendInput {
  surface: Vec3;
  direction: Vec3;
  distance: number;
  halfDistance: number;
}

interface Prober {
  run(sky: SkyViewLut, mode: number, items: number[][]): Promise<Vec3[]>;
  /** `skyViewLutHorizonBlend` of each input. */
  blend(sky: SkyViewLut, inputs: BlendInput[]): Promise<Vec3[]>;
  dispose(): void;
}

const MODE_LUMINANCE = 0;
const MODE_SUN_DISC = 1;
const MODE_SUN_LIGHT = 2;
const MODE_AMBIENT = 3;
const MODE_TRANSMITTANCE = 4;
const MODE_PSI_TEXEL = 5;
const MODE_HORIZON_BLEND = 6;

/** `sample-probe.wgsl` on a 64 x 1 rgba32float target. */
function createProber(g: NodeGpu): Prober {
  const probe = effect(g, probeShader, { label: 'sky-view-lut-sample-probe' });
  const output = target(g, { size: [64, 1], format: 'rgba32float', label: 'sky-view-lut-probe-output' });
  const draw = async (sky: SkyViewLut, mode: number, items: number[][], surfaces: number[][]): Promise<Vec3[]> => {
    expect(items.length).toBeLessThanOrEqual(64);
    const pad = (rows: number[][]) => Array.from({ length: 64 }, (_, i) => [rows[i]?.[0] ?? 0, rows[i]?.[1] ?? 0, rows[i]?.[2] ?? 0, rows[i]?.[3] ?? 0]);
    probe.set({
      sky: skyViewLutUniform(sky),
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      samp: sky.sampler,
      multiScatter: sky.multiScatter,
      probes: { items: pad(items) },
      surfaces: { items: pad(surfaces) },
      probeMode: { mode, _pad0: 0, _pad1: 0, _pad2: 0 },
    });
    frame(g, (current) => current.pass(output, probe));
    const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
    return items.map((_, i) => [pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!] as Vec3);
  };
  return {
    run: (sky, mode, items) => draw(sky, mode, items.map((item) => [item[0]!, item[1]!, item[2]!, 0]), []),
    blend: (sky, inputs) =>
      draw(
        sky,
        MODE_HORIZON_BLEND,
        inputs.map((input) => [...input.direction, input.distance]),
        inputs.map((input) => [...input.surface, input.halfDistance]),
      ),
    dispose() {
      probe.dispose();
    },
  };
}

const referenceCache = new Map<string, ReferenceSky>();
/** The CPU reference of the options, cached: building its tables takes about a second. */
function reference(options: ReferenceOptions): ReferenceSky {
  const key = JSON.stringify(options);
  let sky = referenceCache.get(key);
  if (!sky) {
    sky = referenceSky(options);
    referenceCache.set(key, sky);
  }
  return sky;
}

// The three suns of the contract, at an azimuth that is not on an axis so a mixed-up axis shows.
const SUN_AZIMUTH = 40;
const SUNS = [60, 10, -3].map((elevation) => ({ elevation, direction: unit(elevation, SUN_AZIMUTH) }));

/** Eight directions (elevation, azimuth from the sun's azimuth), none within 0.5 degrees of the horizon. */
const DIRECTIONS: [number, number][] = [
  [80, 40],
  [45, 0],
  [45, 180],
  [20, 90],
  [10, 10],
  [5, 180],
  [-5, 0],
  [-30, 120],
];
const directionsFor = (sunAzimuth: number): Vec3[] => DIRECTIONS.map(([elevation, relative]) => f32(unit(elevation, sunAzimuth + relative)));

const T_TEXELS: [number, number][] = [
  [0, 0],
  [255, 0],
  [64, 16],
  [128, 32],
  [230, 50],
  [255, 63],
];
const PSI_TEXELS: [number, number][] = [
  [2, 3],
  [10, 16],
  [20, 8],
  [28, 28],
];
const SKY_VIEW_TEXELS: [number, number][] = [
  [0, 0],
  [96, 20],
  [20, 50],
  [150, 70],
  [100, 100],
  [191, 107],
];

/** The transmittance table of the item against the CPU integral at each texel's own (r, mu). */
async function checkTransmittanceTexels(sky: SkyViewLut, medium: ReferenceMedium, label: string): Promise<void> {
  const pixels = await sky.transmittance.color.readFloats({ mipLevel: 0, region: 'all' });
  const got: number[] = [];
  const want: number[] = [];
  for (const [i, j] of T_TEXELS) {
    const { r, mu } = transmittanceTexel(medium, i, j);
    const value = transmittanceIntegral(medium, r, mu);
    for (let c = 0; c < 3; c++) {
      got.push(pixels[(j * 256 + i) * 4 + c]!);
      want.push(value[c]!);
    }
    expect(pixels[(j * 256 + i) * 4 + 3]).toBe(1);
  }
  expectClose(`${label} transmittance texels`, got, want, TRANSMITTANCE_TEXEL, (k) => `texel ${JSON.stringify(T_TEXELS[Math.floor(k / 3)])} channel ${k % 3}`);
}

async function checkPsiTexels(sky: SkyViewLut, medium: ReferenceMedium, label: string): Promise<void> {
  const texels = await prober!.run(sky, MODE_PSI_TEXEL, PSI_TEXELS.map(([i, j]) => [i, j, 0]));
  const table = mediumTablesOf(medium).multiScatter;
  const got = flatten(texels);
  const want = PSI_TEXELS.flatMap(([i, j]) => [0, 1, 2].map((c) => table.data[(j * 32 + i) * 4 + c]!));
  expectClose(`${label} multi-scatter texels`, got, want, MULTI_SCATTER, (k) => `texel ${JSON.stringify(PSI_TEXELS[Math.floor(k / 3)])} channel ${k % 3}`);
}

let shared: SkyViewLut | undefined;
let prober: Prober | undefined;

describe('sky-view-lut tables and functions on the GPU', () => {
  beforeAll(async () => {
    if (!gpu) return;
    shared = await createSkyViewLut(gpu, { sunDirection: SUNS[1]!.direction });
    prober = createProber(gpu);
    await encodeSky(gpu, shared);
  });

  afterAll(() => {
    prober?.dispose();
    shared?.dispose();
  });

  // --- tables ---

  mathTest('transmittance table: 6 texels match the CPU integral at the texel\'s own (r, mu)', async () => {
    await checkTransmittanceTexels(shared!, DEFAULT_MEDIUM, 'default');
  });

  mathTest('transmittance lookup at (6360, 1) is the analytic 0.9359, 0.8635, 0.7587 within 0.5%', async () => {
    const [value] = await prober!.run(shared!, MODE_TRANSMITTANCE, [[6360, 1, 0]]);
    const want = [0.9359, 0.8635, 0.7587];
    const worst = Math.max(...want.map((w, c) => Math.abs(value![c]! / w - 1)));
    console.log(`measured worked value (6360, 1): gpu ${value!.join(', ')}, worst relative ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(WORKED_VALUE_REL);
  });

  mathTest('multi-scatter table: 4 texels match the CPU Psi', async () => {
    await checkPsiTexels(shared!, DEFAULT_MEDIUM, 'default');
  });

  mathTest('sky-view table: texels, with the mean throughput in alpha, match the CPU table for 3 suns', async (g) => {
    for (const sun of SUNS) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const pixels = await shared!.skyView.color.readFloats({ mipLevel: 0, region: 'all' });
      const ref = reference({ sunDirection: sun.direction });
      const got: number[] = [];
      const want: number[] = [];
      for (const [i, j] of SKY_VIEW_TEXELS) {
        for (let c = 0; c < 4; c++) {
          got.push(pixels[(j * 192 + i) * 4 + c]!);
          want.push(ref.skyView.data[(j * 192 + i) * 4 + c]!);
        }
      }
      expectClose(`sun ${sun.elevation}° sky-view texels`, got, want, SKY_VIEW_TEXEL, (k) => `texel ${JSON.stringify(SKY_VIEW_TEXELS[Math.floor(k / 4)])} channel ${k % 4}`);
    }
  });

  // --- exported functions ---

  mathTest('skyViewLutLuminance at 8 directions matches the CPU sky for 3 suns', async (g) => {
    for (const sun of SUNS) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const directions = directionsFor(SUN_AZIMUTH);
      const got = await prober!.run(shared!, MODE_LUMINANCE, directions);
      const ref = reference({ sunDirection: sun.direction });
      const want = directions.map((direction) => skyLuminance(ref, direction));
      expectClose(`sun ${sun.elevation}° luminance`, flatten(got), flatten(want), LUMINANCE, (k) => `direction ${JSON.stringify(DIRECTIONS[Math.floor(k / 3)])} channel ${k % 3}`);
    }
  });

  mathTest('skyViewLutLuminance looks straight up (no horizontal part) like the CPU sky', async (g) => {
    for (const sun of SUNS) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const got = await prober!.run(shared!, MODE_LUMINANCE, [[0, 1, 0]]);
      const want = skyLuminance(reference({ sunDirection: sun.direction }), [0, 1, 0]);
      expectClose(`sun ${sun.elevation}° zenith`, got[0]!, want, LUMINANCE);
    }
  });

  mathTest('skyViewLutSunDisc: inside, edge, outside and below the horizon match the CPU for 3 suns', async (g) => {
    for (const sun of SUNS) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const ref = reference({ sunDirection: sun.direction });
      const a = ref.sunAngularRadius;
      const side = (angle: number): Vec3 => {
        const horizontal = Math.hypot(sun.direction[0], sun.direction[2]);
        const perpendicular: Vec3 = [-sun.direction[2] / horizontal, 0, sun.direction[0] / horizontal];
        const v = sun.direction.map((s, c) => s * Math.cos(angle) + perpendicular[c]! * Math.sin(angle));
        return f32(v);
      };
      const inside: Vec3[] = [f32(sun.direction), side(0.5 * a), side(-0.5 * a)];
      const outside: Vec3[] = [side(1.5 * a), side(5 * a), f32(unit(-10, SUN_AZIMUTH)), f32(unit(sun.elevation + 40, SUN_AZIMUTH + 180))];
      const edge = side(0.95 * a);
      const items = [...inside, ...outside, edge];
      const got = await prober!.run(shared!, MODE_SUN_DISC, items);
      const want = items.map((direction) => skySunDisc(ref, direction));
      const sharp = items.length - 1;
      expectClose(`sun ${sun.elevation}° disc`, flatten(got.slice(0, sharp)), flatten(want.slice(0, sharp)), SUN_DISC, (k) => `direction ${Math.floor(k / 3)} channel ${k % 3}`);
      // The edge is smoothstep'd over the outer 10% of the radius, and f32 dot products of unit
      // vectors 1e-5 apart are only good to a few percent of the ramp: check the fraction of the full disc loosely.
      const full = want[0]![0];
      if (full > 0) {
        const fraction = got[sharp]![0] / got[0]![0];
        const wantFraction = want[sharp]![0] / full;
        console.log(`measured sun ${sun.elevation}° disc edge fraction: gpu ${fraction.toFixed(3)}, reference ${wantFraction.toFixed(3)}`);
        expect(Math.abs(fraction - wantFraction)).toBeLessThan(0.15);
        expect(fraction).toBeGreaterThan(0.05);
        expect(fraction).toBeLessThan(0.95);
      } else {
        expect(got[sharp]![0]).toBeLessThan(1e-3);
      }
    }
  });

  /** Cosine of the horizon's zenith angle, from the contract's formula. */
  const horizonCosine = (sky: ReferenceSky): number => {
    const r0 = sky.observerHeight;
    return -Math.sqrt((r0 - 6360) * (r0 + 6360)) / r0;
  };

  mathTest('skyViewLutSunLight matches the CPU for 3 suns and across the horizon', async () => {
    const ref = reference({ sunDirection: SUNS[0]!.direction });
    const elevations = [...SUNS.map((s) => s.elevation), -6, -1, -0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35, 1, 3, 30, 90];
    const items = elevations.map((e) => f32(unit(e, SUN_AZIMUTH)));
    const got = await prober!.run(shared!, MODE_SUN_LIGHT, items);
    const want = items.map((direction) => skySunLight({ ...ref, sunDirection: direction }));
    expectClose('sun light', flatten(got), flatten(want), SUN_LIGHT, (k) => `elevation ${elevations[Math.floor(k / 3)]} channel ${k % 3}`);
  });

  mathTest('skyViewLutAmbient matches the mean of five CPU luminance values for 3 suns', async (g) => {
    for (const sun of SUNS) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const [got] = await prober!.run(shared!, MODE_AMBIENT, [[0, 0, 0]]);
      const want = skyAmbient(reference({ sunDirection: sun.direction }));
      expectClose(`sun ${sun.elevation}° ambient`, got!, want, AMBIENT);
    }
  });

  // --- horizon blend ---

  /** A fixed pseudo-random sequence in [0, 1), so the 50 inputs are the same on every run. */
  const sequence = (seed: number): (() => number) => {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
  };

  mathTest('skyViewLutHorizonBlend at 50 inputs matches the CPU twin for 2 suns', async (g) => {
    for (const sun of [SUNS[1]!, SUNS[2]!]) {
      shared!.set({ sunDirection: sun.direction });
      await encodeSky(g, shared!);
      const random = sequence(7);
      // Surfaces up to 50 times the sun's illuminance, directions down to 8 degrees below the level at any azimuth,
      // distances from 1 m to 30 km against half distances of 250 m to 10 km.
      const inputs: BlendInput[] = Array.from({ length: 50 }, () => ({
        surface: f32([50 * random(), 50 * random(), 50 * random()]),
        direction: f32(unit(-8 * random(), 360 * random())),
        distance: Math.fround(10 ** (4.5 * random())),
        halfDistance: Math.fround(250 * 40 ** random()),
      }));
      const got = await prober!.blend(shared!, inputs);
      const ref = reference({ sunDirection: sun.direction });
      const want = inputs.map((input) => skyHorizonBlend(ref, input.surface, input.direction, input.distance, input.halfDistance));
      // Both ends of the fade are in the set: some inputs keep their surface, some are mostly sky.
      const replaced = inputs.map((input) => 1 - 2 ** (-input.distance / input.halfDistance));
      expect(Math.min(...replaced)).toBeLessThan(0.05);
      expect(Math.max(...replaced)).toBeGreaterThan(0.95);
      expectClose(`sun ${sun.elevation}° horizon blend`, flatten(got), flatten(want), LUMINANCE, (k) => `input ${Math.floor(k / 3)} ${JSON.stringify(inputs[Math.floor(k / 3)])} channel ${k % 3}`);
    }
  });

  mathTest('skyViewLutHorizonBlend: the surface at 0, half the sky at one half distance, 1/16 of the surface at four', async (g) => {
    shared!.set({ sunDirection: SUNS[1]!.direction });
    await encodeSky(g, shared!);
    const surface: Vec3 = [4, 2, 1];
    // Looking down towards the sun's azimuth, where the horizon sky is bright and red-ish.
    const direction = f32(unit(-1, SUN_AZIMUTH));
    const horizonDirection = f32(normalize([direction[0], 0.003, direction[2]]));
    const [horizon] = await prober!.run(shared!, MODE_LUMINANCE, [horizonDirection]);
    const half = 2500;
    const [none, mean, sixteenth, mostly] = await prober!.blend(
      shared!,
      [0, half, 4 * half, 40 * half].map((distance) => ({ surface, direction, distance, halfDistance: half })),
    );
    expect(none).toEqual(surface);
    expectClose('blend at one half distance', mean!, surface.map((s, c) => (s + horizon![c]!) / 2), LUMINANCE);
    expectClose('blend at four half distances', sixteenth!, surface.map((s, c) => s / 16 + (horizon![c]! * 15) / 16), LUMINANCE);
    expectClose('blend at forty half distances', mostly!, horizon!, LUMINANCE);
    // The sky it fades into is not the surface's colour, or the checks above would hold for any mix.
    expect(Math.abs(horizon![0] - surface[0]) / surface[0]).toBeGreaterThan(0.1);
  });

  mathTest('skyViewLutHorizonBlend: no distance or no half distance keeps the surface, any other input stays finite', async (g) => {
    shared!.set({ sunDirection: SUNS[1]!.direction });
    await encodeSky(g, shared!);
    const surface: Vec3 = [4, 2, 1];
    const direction = f32(unit(-1, SUN_AZIMUTH));
    const kept = await prober!.blend(shared!, [
      { surface, direction, distance: 0, halfDistance: 2500 },
      { surface, direction, distance: -100, halfDistance: 2500 },
      { surface, direction, distance: 100, halfDistance: 0 },
      { surface, direction, distance: 100, halfDistance: -2500 },
      { surface, direction, distance: 0, halfDistance: 0 },
    ]);
    for (const value of kept) expect(value).toEqual(surface);

    const sunHorizon = f32(unit(0, SUN_AZIMUTH));
    const [fromAbove, fromBelow, towardsSun] = await prober!.blend(shared!, [
      { surface, direction: [0, 1, 0], distance: 5000, halfDistance: 2500 },
      { surface, direction: [0, -1, 0], distance: 5000, halfDistance: 2500 },
      { surface, direction: sunHorizon, distance: 5000, halfDistance: 2500 },
    ]);
    expectClose('no horizontal part, looking up', fromAbove!, towardsSun!, LUMINANCE);
    expectClose('no horizontal part, looking down', fromBelow!, towardsSun!, LUMINANCE);

    const extremes = await prober!.blend(shared!, [
      { surface, direction, distance: 1e30, halfDistance: 2500 },
      { surface, direction, distance: Infinity, halfDistance: 2500 },
      { surface, direction, distance: 100, halfDistance: 1e-30 },
      { surface, direction, distance: 1e-30, halfDistance: 2500 },
      { surface, direction: [0, -1, 0], distance: 1e30, halfDistance: 1e-30 },
    ]);
    for (const value of extremes) for (const channel of value) expect(Number.isFinite(channel)).toBe(true);
    expectClose('a distance of 1e30 is all sky', extremes[0]!, extremes[1]!, LUMINANCE);

    // The same with a sun straight overhead (no azimuth) and nothing to turn towards.
    shared!.set({ sunDirection: [0, 1, 0] });
    await encodeSky(g, shared!);
    const overhead = await prober!.blend(shared!, [
      { surface, direction: [0, 1, 0], distance: 5000, halfDistance: 2500 },
      { surface, direction: [0, -1, 0], distance: 5000, halfDistance: 2500 },
      { surface, direction: [1, 0, 0], distance: 5000, halfDistance: 2500 },
    ]);
    for (const value of overhead) for (const channel of value) expect(Number.isFinite(channel)).toBe(true);
    expectClose('overhead sun, no horizontal part', overhead[0]!, overhead[2]!, LUMINANCE);
    expectClose('overhead sun, looking down', overhead[1]!, overhead[2]!, LUMINANCE);
    shared!.set({ sunDirection: SUNS[1]!.direction });
    await encodeSky(g, shared!);
  });

  // --- physical checks, on the GPU output ---

  mathTest('physical: blue over red at the zenith at 60 degrees, red over blue towards a sun at 2 degrees', async (g) => {
    shared!.set({ sunDirection: unit(60, SUN_AZIMUTH) });
    await encodeSky(g, shared!);
    const [zenith] = await prober!.run(shared!, MODE_LUMINANCE, [[0, 1, 0]]);
    console.log(`measured zenith blue/red at 60°: ${(zenith![2] / zenith![0]).toFixed(3)}`);
    expect(zenith![2] / zenith![0]).toBeGreaterThan(2);

    shared!.set({ sunDirection: unit(2, SUN_AZIMUTH) });
    await encodeSky(g, shared!);
    const [towardsSun] = await prober!.run(shared!, MODE_LUMINANCE, [f32(unit(5, SUN_AZIMUTH))]);
    console.log(`measured red/blue 5° above the horizon at the sun's azimuth, sun at 2°: ${(towardsSun![0] / towardsSun![2]).toFixed(3)}`);
    expect(towardsSun![0] / towardsSun![2]).toBeGreaterThan(1);
  });

  mathTest('physical: the zenith at -18 degrees is below 1e-3 of the zenith at 60 degrees', async (g) => {
    shared!.set({ sunDirection: unit(60, SUN_AZIMUTH) });
    await encodeSky(g, shared!);
    const [day] = await prober!.run(shared!, MODE_LUMINANCE, [[0, 1, 0]]);
    shared!.set({ sunDirection: unit(-18, SUN_AZIMUTH) });
    await encodeSky(g, shared!);
    const [night] = await prober!.run(shared!, MODE_LUMINANCE, [[0, 1, 0]]);
    const ratio = luminanceY(night!) / luminanceY(day!);
    console.log(`measured zenith luminance at -18° over 60°: ${ratio.toExponential(2)}`);
    expect(ratio).toBeLessThan(1e-3);
    expect(luminanceY(night!)).toBeGreaterThanOrEqual(0);
  });

  mathTest('physical: with the sun at -3 degrees the sky is brighter towards the sun\'s azimuth than away from it', async (g) => {
    shared!.set({ sunDirection: unit(-3, SUN_AZIMUTH) });
    await encodeSky(g, shared!);
    const [towards, away] = await prober!.run(shared!, MODE_LUMINANCE, [f32(unit(10, SUN_AZIMUTH)), f32(unit(10, SUN_AZIMUTH + 180))]);
    console.log(`measured twilight arch: towards ${luminanceY(towards!).toExponential(3)}, away ${luminanceY(away!).toExponential(3)}`);
    expect(luminanceY(towards!)).toBeGreaterThan(luminanceY(away!));
  });

  mathTest('physical: sun light is 0 more than the sun\'s radius below the horizon and has no jump around it', async () => {
    const ref = reference({ sunDirection: SUNS[0]!.direction });
    const muH = horizonCosine(ref);
    const a = ref.sunAngularRadius;
    const below = [-0.35, -0.5, -1, -3, -10, -45].map((e) => f32(unit(e, SUN_AZIMUTH)));
    const belowGot = await prober!.run(shared!, MODE_SUN_LIGHT, below);
    for (const light of belowGot) expect(light).toEqual([0, 0, 0]);
    expect(Math.sin(rad(-0.35))).toBeLessThan(muH - a);

    // A scan from -0.6 to +0.6 degrees in steps of 0.01.
    const elevations = Array.from({ length: 121 }, (_, i) => -0.6 + i * 0.01);
    const scan: Vec3[] = [];
    for (let start = 0; start < elevations.length; start += 64) {
      const items = elevations.slice(start, start + 64).map((e) => f32(unit(e, SUN_AZIMUTH)));
      scan.push(...(await prober!.run(shared!, MODE_SUN_LIGHT, items)));
    }
    const top = scan[scan.length - 1]!;
    let largestStep = 0;
    for (let i = 1; i < scan.length; i++) {
      for (let c = 0; c < 3; c++) {
        const step = scan[i]![c]! - scan[i - 1]![c]!;
        expect(step, `sun light must not decrease with elevation (${elevations[i]!.toFixed(2)} degrees, channel ${c})`).toBeGreaterThanOrEqual(-2e-3 * scan[i]![c]!);
        largestStep = Math.max(largestStep, Math.abs(step) / top[c]!);
      }
    }
    console.log(`measured largest step of sun light per 0.01 degree, as a fraction of its value at +0.6 degrees: ${largestStep.toFixed(4)}`);
    // Contract: "changes by less than 2% of its value at the horizon per 0.01 degree". That cannot hold for
    // any shader: the transmittance of the table grows by 6% (red) to 40% (blue) of its horizon value per 0.01
    // degree (the CPU reference shows the same), and the smoothstep over the sun's diameter (0.533 degrees)
    // adds up to 2.8% of the full value. So the test bounds the step by a fraction of the value 0.6 degrees
    // above the horizon, where the sun is fully visible; a hard edge would step by half of it or more.
    // See handoff/questions-tests.md.
    expect(largestStep).toBeLessThan(0.06);
    expect(scan[Math.round(0.6 / 0.01)]![0], 'the sun centred on the horizon is partly visible').toBeGreaterThan(0);
    expect(top[0]).toBeGreaterThan(scan[Math.round(0.6 / 0.01)]![0]);
  });

  // --- linearity in the sun's illuminance, and that Psi does not depend on it ---

  mathTest('the sky view with sunIlluminance (3, 3, 3) is 3 times the one with (1, 1, 1), and Psi is the same', async (g) => {
    const sun = SUNS[1]!;
    shared!.set({ sunDirection: sun.direction });
    await encodeSky(g, shared!);
    const directions = directionsFor(SUN_AZIMUTH);
    const unitLuminance = await prober!.run(shared!, MODE_LUMINANCE, directions);
    const psiTexels = PSI_TEXELS.map(([i, j]) => [i, j, 0]);
    const unitPsi = flatten(await prober!.run(shared!, MODE_PSI_TEXEL, psiTexels));

    // A sky created with the illuminance from the start, so a multi-scatter table built with it shows.
    const bright = await createSkyViewLut(g, { sunDirection: sun.direction, sunIlluminance: [3, 3, 3] });
    try {
      await encodeSky(g, bright);
      const brightLuminance = await prober!.run(bright, MODE_LUMINANCE, directions);
      const brightPsi = flatten(await prober!.run(bright, MODE_PSI_TEXEL, psiTexels));
      expectClose('Psi with sunIlluminance 3 against 1', brightPsi, unitPsi, { rel: 1e-3, abs: 1e-6 });
      // Below the horizon the sky is nearly black (1e-6), where a half float has an absolute step of 6e-8.
      expectClose('luminance with sunIlluminance 3 against 3 times 1', flatten(brightLuminance), flatten(unitLuminance).map((v) => 3 * v), LINEARITY, (k) => `direction ${JSON.stringify(DIRECTIONS[Math.floor(k / 3)])} channel ${k % 3}`);
    } finally {
      bright.dispose();
    }

    // The same through `set`, which re-renders the sky view only.
    shared!.set({ sunIlluminance: [3, 3, 3] });
    await encodeSky(g, shared!);
    const viaSet = await prober!.run(shared!, MODE_LUMINANCE, directions);
    shared!.set({ sunIlluminance: [1, 1, 1] });
    await encodeSky(g, shared!);
    expectClose('luminance set to illuminance 3 against 3 times 1', flatten(viaSet), flatten(unitLuminance).map((v) => 3 * v), LINEARITY, (k) => `direction ${JSON.stringify(DIRECTIONS[Math.floor(k / 3)])} channel ${k % 3}`);
    // The CPU sky for a tinted illuminance, to see that the tint reaches every term.
    const tinted = reference({ sunDirection: sun.direction, sunIlluminance: [2, 1, 0.5] });
    const unitRef = reference({ sunDirection: sun.direction });
    const wantTint = skyLuminance(tinted, directions[1]!);
    const wantUnit = skyLuminance(unitRef, directions[1]!);
    for (let c = 0; c < 3; c++) expect(wantTint[c]! / wantUnit[c]!).toBeCloseTo([2, 1, 0.5][c]!, 2);
  });

  // --- another altitude and another medium ---

  mathTest('an observer at 1500 m: luminance, sun disc and sun light match the CPU', async (g) => {
    const sun = SUNS[1]!;
    const high = await createSkyViewLut(g, { sunDirection: sun.direction, altitude: 1500 });
    try {
      await encodeSky(g, high);
      const ref = reference({ sunDirection: sun.direction, altitude: 1500 });
      const directions = directionsFor(SUN_AZIMUTH);
      const got = await prober!.run(high, MODE_LUMINANCE, directions);
      expectClose('1500 m luminance', flatten(got), flatten(directions.map((d) => skyLuminance(ref, d))), LUMINANCE, (k) => `direction ${JSON.stringify(DIRECTIONS[Math.floor(k / 3)])} channel ${k % 3}`);
      const [disc] = await prober!.run(high, MODE_SUN_DISC, [f32(sun.direction)]);
      expectClose('1500 m disc', disc!, skySunDisc(ref, f32(sun.direction)), SUN_DISC);
      const items = [-1.2, -0.8, 10].map((e) => f32(unit(e, SUN_AZIMUTH)));
      const light = await prober!.run(high, MODE_SUN_LIGHT, items);
      expectClose('1500 m sun light', flatten(light), flatten(items.map((direction) => skySunLight({ ...ref, sunDirection: direction }))), SUN_LIGHT);
      // At 1500 m the horizon is 1.2 degrees below the level, so the sun at -0.8 degrees is still seen.
      expect(light[1]![0]).toBeGreaterThan(0);
      await checkTransmittanceTexels(high, DEFAULT_MEDIUM, '1500 m');
    } finally {
      high.dispose();
    }
  });

  mathTest('a changed medium reaches all three tables', async (g) => {
    const sun = SUNS[1]!;
    const medium: Partial<ReferenceMedium> = {
      rayleighScaleHeight: 7,
      mieScaleHeight: 2,
      mieG: 0.6,
      ozoneWidth: 10,
      groundAlbedo: [0.5, 0.2, 0.1],
      atmosphereRadius: 6480,
    };
    const changed = await createSkyViewLut(g, { sunDirection: sun.direction });
    try {
      await encodeSky(g, changed);
      changed.set({ medium });
      await encodeSky(g, changed);
      const merged: ReferenceMedium = { ...DEFAULT_MEDIUM, ...medium };
      await checkTransmittanceTexels(changed, merged, 'changed medium');
      await checkPsiTexels(changed, merged, 'changed medium');
      const ref = reference({ sunDirection: sun.direction, medium });
      const directions = directionsFor(SUN_AZIMUTH);
      const got = await prober!.run(changed, MODE_LUMINANCE, directions);
      expectClose('changed medium luminance', flatten(got), flatten(directions.map((d) => skyLuminance(ref, d))), LUMINANCE, (k) => `direction ${JSON.stringify(DIRECTIONS[Math.floor(k / 3)])} channel ${k % 3}`);
      const [light] = await prober!.run(changed, MODE_SUN_LIGHT, [f32(sun.direction)]);
      expectClose('changed medium sun light', light!, skySunLight(ref), SUN_LIGHT);
      expect(skyTransmittance(ref, ref.observerHeight, 0.5)[0]).toBeGreaterThan(0);
    } finally {
      changed.dispose();
    }
  });
});

describe('the ground seen from the observer', () => {
  // Near the planet's radius, length(vec3f(0, observerHeight, 0)) can be one f32 step (0.49 m) off at
  // some heights. The ground hits of skyViewLutSunDisc and skyViewLutLuminance must use the observer's
  // own height: at each f32 height from 1 to 20 m, with the sun on the horizon's dip, a direction 4%
  // under the dip meets the ground (no disc) and one 4% over it does not (the disc is there).
  mathTest('the sun disc is cut at the true horizon at every f32 height from 1 to 20 m', async (g) => {
    const sky = await createSkyViewLut(g, { sunDirection: [1, 0, 0], altitude: 2 });
    const horizonProber = createProber(g);
    try {
      const wrong: string[] = [];
      for (let step = 0; step < 40; step++) {
        const observerHeight = Math.fround(6360.001 + step * 0.00048828125);
        const altitude = (observerHeight - 6360) * 1000;
        const dip = Math.sqrt(2 * (observerHeight - 6360) / 6360);
        const at = (elevation: number): Vec3 => f32([Math.cos(elevation), Math.sin(elevation), 0]);
        sky.set({ altitude, sunDirection: at(-dip) });
        await encodeSky(g, sky);
        const [under, over] = await horizonProber.run(sky, MODE_SUN_DISC, [at(-1.04 * dip), at(-0.96 * dip)]);
        if (under![0] !== 0 || !(over![0] > 0)) wrong.push(`${altitude.toFixed(3)} m: under ${under![0]}, over ${over![0]}`);
      }
      expect(wrong, wrong.join('; ')).toEqual([]);
    } finally {
      horizonProber.dispose();
      sky.dispose();
    }
  });
});

