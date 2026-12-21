/**
 * Every exported function of `hosek-wilkie-sky.wgsl` against its CPU twin (`hosek-wilkie-sky.ts`), on
 * the native adapter, through `sample-probe.wgsl`:
 *   (a) the worked value of the contract (red at the zenith, sun on the horizon, turbidity 1, albedo 0);
 *   (b) 24 states (turbidity 1..10, albedo 0..1, sun 0..90 degrees) x 128 directions over the upper
 *       hemisphere, plus 64 below it, fixed seed;
 *   (c) the angle to the sun near 0, where acos would lose it;
 *   (d) the uniform read back member by member.
 * Pass when |gpu - cpu| <= 2e-5 |cpu| + 1e-6 per channel, plus, for F and the radiance, an allowance
 * for the cancellation inside F (`termAllowance`). The CPU gets the state and the inputs as
 * the shader holds them (rounded to f32). Skipped with a message when no native adapter can be
 * acquired, failed in the CI GPU job. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  hosekWilkieSkyChiCpu,
  hosekWilkieSkyDistributionCpu,
  hosekWilkieSkyRadianceAnglesCpu,
  hosekWilkieSkyRadianceCpu,
  hosekWilkieSkyState,
  type HosekWilkieSkyStateValue,
  type Vec3,
} from './hosek-wilkie-sky';
import { MODE, createRandom, randomDirection, roundedCase, roundedState, runProbe, type NodeGpu, type ProbeCase } from './probe';

const TOLERANCE = { relative: 2e-5, absolute: 1e-6 };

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

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  it(name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of this file were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

function cpu(mode: number, state: HosekWilkieSkyStateValue, c: ProbeCase): number[] {
  switch (mode) {
    case MODE.radiance:
      return hosekWilkieSkyRadianceCpu(state, c.direction);
    case MODE.radianceAngles:
      return hosekWilkieSkyRadianceAnglesCpu(state, c.theta, c.gamma);
    case MODE.distribution:
      return hosekWilkieSkyDistributionCpu(state, c.cosTheta, c.gamma);
    case MODE.chi:
      return hosekWilkieSkyChiCpu(state.h, Math.cos(c.gamma));
    default: {
      const s = state.sunDirection;
      const d = c.direction;
      const cross = Math.hypot(d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]);
      return [Math.atan2(cross, d[0] * s[0] + d[1] * s[1] + d[2] * s[2])];
    }
  }
}

interface Measured {
  worstUse: number;
  worstRelative: number;
  largest: number;
  notFinite: number;
  worstCase?: string;
}

const total: Record<string, Measured> = {};

/**
 * F sums terms that cancel: in the blue channel at turbidity 1, C = -41.0 and D = 41.2 leave about 0.2.
 * f32 rounds each term to 6e-8 of its size, so the error of F is bounded by the size of the terms, not of
 * the result: 2e-6 (|C| + |D| + |F| + |G| + |I|) (1 + |A|), times L_M for the radiance.
 */
function termAllowance(mode: number, s: HosekWilkieSkyStateValue, k: number): number {
  if (mode !== MODE.radiance && mode !== MODE.radianceAngles && mode !== MODE.distribution) return 0;
  const terms = (Math.abs(s.c[k]!) + Math.abs(s.d[k]!) + Math.abs(s.f[k]!) + Math.abs(s.g[k]!) + Math.abs(s.i[k]!)) * (1 + Math.abs(s.a[k]!));
  return 2e-6 * terms * (mode === MODE.distribution ? 1 : s.radiance[k]!);
}

async function compare(g: NodeGpu, name: string, mode: number, state: HosekWilkieSkyStateValue, cases: readonly ProbeCase[], tolerance = TOLERANCE): Promise<Measured> {
  const texels = await runProbe(g, state, cases, mode);
  const channels = mode === MODE.angle ? 1 : 3;
  const rounded = roundedState(state);
  const m: Measured = total[name] ?? { worstUse: 0, worstRelative: 0, largest: 0, notFinite: 0 };
  cases.forEach((original, i) => {
    const expected = cpu(mode, rounded, roundedCase(original));
    for (let channel = 0; channel < channels; channel++) {
      const actual = texels[i * 4 + channel]!;
      const wanted = expected[channel]!;
      if (!Number.isFinite(actual) || !Number.isFinite(wanted)) {
        m.notFinite++;
        continue;
      }
      const error = Math.abs(actual - wanted);
      const use = error / (tolerance.relative * Math.abs(wanted) + tolerance.absolute + termAllowance(mode, rounded, channel));
      if (use > m.worstUse) m.worstCase = `cpu ${wanted.toPrecision(5)} gpu ${actual.toPrecision(5)} dir ${original.direction.map((v) => v.toFixed(4))} cos ${original.cosTheta.toFixed(4)} gamma ${original.gamma.toFixed(4)} terms C ${rounded.c[channel]!.toFixed(3)} D ${rounded.d[channel]!.toFixed(3)} I ${rounded.i[channel]!.toFixed(3)} LM ${rounded.radiance[channel]!.toFixed(3)}`;
      m.worstUse = Math.max(m.worstUse, use);
      m.worstRelative = Math.max(m.worstRelative, error / Math.max(Math.abs(wanted), 1e-6));
      m.largest = Math.max(m.largest, Math.abs(wanted));
    }
  });
  total[name] = m;
  return m;
}

function report(name: string, count: number): Measured {
  const m = total[name]!;
  console.info(`[hosek-wilkie-sky gpu] ${name}: worst relative = ${m.worstRelative.toExponential(2)}, tolerance use = ${m.worstUse.toFixed(3)}, largest value ${m.largest.toPrecision(4)} (${count} cases); worst at ${m.worstCase}`);
  return m;
}

function expectWithin(m: Measured): void {
  expect(m.notFinite).toBe(0);
  expect(m.largest).toBeGreaterThan(0);
  expect(m.worstUse).toBeLessThanOrEqual(1);
}

const deg = (d: number) => (d * Math.PI) / 180;
const sunAt = (elevation: number, azimuth = 0): Vec3 => [Math.cos(deg(elevation)) * Math.cos(deg(azimuth)), Math.sin(deg(elevation)), Math.cos(deg(elevation)) * Math.sin(deg(azimuth))];

describe('worked value', () => {
  gpuTest('red at the zenith, sun on the horizon, turbidity 1, albedo 0, is 0.418436', async (g) => {
    const state = hosekWilkieSkyState({ sunDirection: [1, 0, 0], turbidity: 1, albedo: 0 });
    const texels = await runProbe(g, state, [{ direction: [0, 1, 0], theta: 0, gamma: Math.PI / 2, cosTheta: 1 }], MODE.radiance);
    expect(Math.abs(texels[0]! - 0.4184359573)).toBeLessThanOrEqual(0.4184359573 * 2e-5);
  });
});

describe('random states and directions', () => {
  const random = createRandom(2012);
  const states = Array.from({ length: 24 }, (_, k) => {
    // The first four are the corners of the table; the others are random.
    const corners = [
      { turbidity: 1, albedo: 0, elevation: 0 },
      { turbidity: 10, albedo: 1, elevation: 90 },
      { turbidity: 1, albedo: 1, elevation: 90 },
      { turbidity: 10, albedo: 0, elevation: 0.5 },
    ];
    const p = corners[k] ?? { turbidity: 1 + 9 * random(), albedo: random(), elevation: 90 * random() ** 1.5 };
    return hosekWilkieSkyState({ sunDirection: sunAt(p.elevation, 360 * random()), turbidity: p.turbidity, albedo: p.albedo });
  });
  const casesOf = (count: number, upper: boolean): ProbeCase[] =>
    Array.from({ length: count }, () => {
      const direction = randomDirection(random, upper);
      return { direction, theta: Math.acos(Math.min(Math.abs(direction[1]), 1)), gamma: Math.PI * random(), cosTheta: 1.2 * random() - 0.1 };
    });
  const upper = states.map(() => casesOf(128, true));
  const lower = states.map(() => casesOf(64, false));

  const functions = [
    ['hosekWilkieSkyRadiance', MODE.radiance],
    ['hosekWilkieSkyRadianceAngles', MODE.radianceAngles],
    ['hosekWilkieSkyDistribution', MODE.distribution],
    ['hosekWilkieSkyChi', MODE.chi],
    ['hosekWilkieSkyAngle', MODE.angle],
  ] as const;
  for (const [name, mode] of functions) {
    gpuTest(`${name} matches its CPU twin`, async (g) => {
      let count = 0;
      for (let k = 0; k < states.length; k++) {
        const cases = mode === MODE.radiance || mode === MODE.angle ? [...upper[k]!, ...lower[k]!] : upper[k]!;
        await compare(g, name, mode, states[k]!, cases);
        count += cases.length;
      }
      expectWithin(report(name, count));
    });
  }
});

describe('edges', () => {
  gpuTest('the angle to the sun stays accurate within a degree of it', async (g) => {
    const state = hosekWilkieSkyState({ sunDirection: sunAt(35, 20) });
    const cases: ProbeCase[] = [0, 1e-4, 1e-3, 3e-3, 1e-2, 0.5, 1].map((offset) => ({ direction: sunAt(35 + offset, 20), theta: 0, gamma: 0, cosTheta: 1 }));
    // Absolute: the angle near 0; acos(dot) would be off by up to 3.5e-4 rad here.
    expectWithin(await compare(g, 'angle near the sun', MODE.angle, state, cases, { relative: 2e-3, absolute: 2e-6 }));
    report('angle near the sun', cases.length);
  });

  gpuTest('the state reaches the shader member by member', async (g) => {
    const state = hosekWilkieSkyState({ sunDirection: sunAt(17, 33), turbidity: 4.3, albedo: [0.2, 0.4, 0.6] });
    const rows: Vec3[] = [state.a, state.b, state.c, state.d, state.e, state.f, state.g, state.h, state.i, state.radiance, state.sunDirection];
    const cases = rows.map(() => ({ direction: [0, 1, 0] as Vec3, theta: 0, gamma: 0, cosTheta: 1 }));
    const texels = await runProbe(g, state, cases, MODE.members);
    rows.forEach((row, k) => {
      expect(Array.from(texels.subarray(k * 4, k * 4 + 3)), `row ${k}`).toEqual(row.map(Math.fround));
      expect(texels[k * 4 + 3]).toBe(0);
    });
  });
});
