/**
 * Every exported function of `filmic-tone-curves.wgsl` against its CPU twin (`filmic-tone-curves.ts`),
 * on the native adapter, through `sample-probe.wgsl`:
 *   (a) the worked values of the contract, also against the hand-computed numbers;
 *   (b) 320 pseudo-random colours over 16 stops (and some negative channels), random whites and
 *       random valid Hable curves, fixed seed;
 *   (c) the branch edges of PBR Neutral and the clamps of the inverses;
 *   (d) round trips on the GPU: inverse(curve(x)) = x.
 * Forward curves pass when |gpu - cpu| <= 2e-6 |cpu| + 1e-6 per channel; the inverses amplify the f32
 * rounding of their input by the slope of the inverse, so they get 1e-4 |cpu| + 1e-5 (1e-3 at the
 * 0.9999 ceiling of PBR Neutral's inverse). The CPU inputs
 * are the numbers the shader receives (rounded to f32). Skipped with a message when no native
 * adapter can be acquired, failed in the CI GPU job. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  FILMIC_TONE_CURVES_HABLE_DEFAULTS,
  filmicToneCurvesHableCpu,
  filmicToneCurvesHableInverseCpu,
  filmicToneCurvesHablePartialCpu,
  filmicToneCurvesHableUniform,
  filmicToneCurvesLuminanceCpu,
  filmicToneCurvesPbrNeutralCpu,
  filmicToneCurvesPbrNeutralInverseCpu,
  filmicToneCurvesReinhardCpu,
  filmicToneCurvesReinhardExtendedCpu,
  filmicToneCurvesReinhardExtendedInverseCpu,
  filmicToneCurvesReinhardExtendedLuminanceCpu,
  type FilmicToneCurvesHableOptions,
  type Vec3,
} from './filmic-tone-curves';
import { MODE, createRandom, probeCase, roundedCase, runProbe, type NodeGpu, type ProbeCase } from './probe';

const FORWARD = { relative: 2e-6, absolute: 1e-6 };
const INVERSE = { relative: 1e-4, absolute: 1e-5 };
// PBR Neutral's inverse at its ceiling 0.9999 divides by 1 - 0.9999: the f32 rounding of that difference is
// 6e-4 of it, and the result (near 577) carries it.
const CLAMPED_TOP = { relative: 1e-3, absolute: 1e-5 };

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

/** The CPU twin of each probe mode, on the rounded case. */
function cpu(mode: number, c: ProbeCase): number[] {
  switch (mode) {
    case MODE.reinhard:
      return filmicToneCurvesReinhardCpu(c.color);
    case MODE.reinhardExtended:
      return filmicToneCurvesReinhardExtendedCpu(c.color, c.white);
    case MODE.reinhardExtendedLuminance:
      return filmicToneCurvesReinhardExtendedLuminanceCpu(c.color, c.white);
    case MODE.reinhardExtendedInverse:
      return filmicToneCurvesReinhardExtendedInverseCpu(c.color, c.white);
    case MODE.hablePartial:
      return filmicToneCurvesHablePartialCpu(c.color, c.curve);
    case MODE.hable:
      return filmicToneCurvesHableCpu(c.color, c.curve);
    case MODE.hableInverse:
      return filmicToneCurvesHableInverseCpu(c.color, c.curve);
    case MODE.pbrNeutral:
      return filmicToneCurvesPbrNeutralCpu(c.color);
    case MODE.pbrNeutralInverse:
      return filmicToneCurvesPbrNeutralInverseCpu(c.color);
    case MODE.luminance:
      return [filmicToneCurvesLuminanceCpu(c.color)];
    case MODE.hableDefaultConstant:
      return filmicToneCurvesHableCpu(c.color, roundedCase(probeCase([0, 0, 0])).curve);
    default:
      throw new Error(`no CPU twin for mode ${mode}`);
  }
}

interface Measured {
  worstUse: number;
  worstAbsolute: number;
  largest: number;
  notFinite: number;
}

async function compare(g: NodeGpu, name: string, mode: number, cases: readonly ProbeCase[], tolerance = FORWARD): Promise<Measured> {
  const texels = await runProbe(g, cases, mode);
  const channels = mode === MODE.luminance ? 1 : 3;
  const measured: Measured = { worstUse: 0, worstAbsolute: 0, largest: 0, notFinite: 0 };
  cases.forEach((original, i) => {
    const expected = cpu(mode, roundedCase(original));
    for (let channel = 0; channel < channels; channel++) {
      const actual = texels[i * 4 + channel]!;
      const wanted = expected[channel]!;
      if (!Number.isFinite(actual) || !Number.isFinite(wanted)) {
        measured.notFinite++;
        continue;
      }
      const error = Math.abs(actual - wanted);
      measured.worstUse = Math.max(measured.worstUse, error / (tolerance.relative * Math.abs(wanted) + tolerance.absolute));
      measured.worstAbsolute = Math.max(measured.worstAbsolute, error);
      measured.largest = Math.max(measured.largest, Math.abs(wanted));
    }
  });
  console.info(
    `[filmic-tone-curves gpu] ${name}: worst |gpu - cpu| = ${measured.worstAbsolute.toExponential(2)}, ` +
      `tolerance use = ${measured.worstUse.toFixed(3)}, largest value ${measured.largest.toPrecision(4)} (${cases.length} cases)`,
  );
  return measured;
}

function expectWithin(measured: Measured): void {
  expect(measured.notFinite).toBe(0);
  expect(measured.largest).toBeGreaterThan(0);
  expect(measured.worstUse).toBeLessThanOrEqual(1);
}

// --- (a) worked values ---------------------------------------------------------------------------

describe('worked values', () => {
  const worked: { name: string; mode: number; input: ProbeCase; expected: number[] }[] = [
    { name: 'Reinhard 1 -> 0.5', mode: MODE.reinhard, input: probeCase([1, 0, 3]), expected: [0.5, 0, 0.75] },
    { name: 'extended Reinhard, W = 4', mode: MODE.reinhardExtended, input: probeCase([1, 4, 0.5], 4), expected: [0.53125, 1, 0.34375] },
    { name: 'extended Reinhard inverse, W = 4', mode: MODE.reinhardExtendedInverse, input: probeCase([0.53125, 1, 0.34375], 4), expected: [1, 4, 0.5] },
    { name: 'Hable f(2), f(11.2)', mode: MODE.hablePartial, input: probeCase([2, 11.2, 0]), expected: [0.3574297, 0.7251294, 0] },
    { name: 'Hable curve(1), curve(W / b)', mode: MODE.hable, input: probeCase([1, 5.6, 0]), expected: [0.4929185, 1, 0] },
    { name: 'Hable from the WGSL constant', mode: MODE.hableDefaultConstant, input: probeCase([1, 5.6, 0]), expected: [0.4929185, 1, 0] },
    { name: 'PBR Neutral (2, 1, 0.5)', mode: MODE.pbrNeutral, input: probeCase([2, 1, 0.5]), expected: [0.96, 0.5340905, 0.3211358] },
    { name: 'PBR Neutral grey 0.5', mode: MODE.pbrNeutral, input: probeCase([0.5, 0.5, 0.5]), expected: [0.46, 0.46, 0.46] },
  ];

  gpuTest('match the hand-computed numbers to 3e-6', async (g) => {
    for (const w of worked) {
      const texels = await runProbe(g, [w.input], w.mode);
      w.expected.forEach((value, channel) => {
        expect(Math.abs(texels[channel]! - value), `${w.name}, channel ${channel}: ${texels[channel]}`).toBeLessThanOrEqual(3e-6 * Math.abs(value) + 1e-6);
      });
    }
  });
});

// --- (b) random cases ----------------------------------------------------------------------------

function randomCurve(random: () => number): FilmicToneCurvesHableOptions {
  for (;;) {
    const d = FILMIC_TONE_CURVES_HABLE_DEFAULTS;
    const jitter = (value: number, spread: number) => value * (1 + spread * (2 * random() - 1));
    const candidate = {
      shoulderStrength: jitter(d.shoulderStrength, 0.5),
      linearStrength: jitter(d.linearStrength, 0.5),
      linearAngle: jitter(d.linearAngle, 0.5),
      toeStrength: jitter(d.toeStrength, 0.5),
      toeNumerator: jitter(d.toeNumerator, 0.4),
      toeDenominator: jitter(d.toeDenominator, 0.4),
      whitePoint: jitter(d.whitePoint, 0.6),
      exposureBias: jitter(1.5, 0.5),
    };
    try {
      return filmicToneCurvesHableUniform(candidate);
    } catch {
      // Draw again: only valid curves are compared.
    }
  }
}

function randomCases(seed: number, count: number, display = false): ProbeCase[] {
  const random = createRandom(seed);
  const channel = () => {
    if (display) return random() * 1.2 - 0.1;
    const r = random();
    if (r < 0.04) return -random();
    if (r < 0.08) return 0;
    return 2 ** (-8 + 16 * random());
  };
  return Array.from({ length: count }, () => ({
    color: [channel(), channel(), channel()] as Vec3,
    white: 1 + 15 * random(),
    curve: randomCurve(random),
  }));
}

describe('random cases', () => {
  const forward = randomCases(7, 320);
  const display = randomCases(11, 320, true);
  const modes = [
    ['filmicToneCurvesReinhard', MODE.reinhard],
    ['filmicToneCurvesReinhardExtended', MODE.reinhardExtended],
    ['filmicToneCurvesReinhardExtendedLuminance', MODE.reinhardExtendedLuminance],
    ['filmicToneCurvesHablePartial', MODE.hablePartial],
    ['filmicToneCurvesHable', MODE.hable],
    ['filmicToneCurvesPbrNeutral', MODE.pbrNeutral],
    ['filmicToneCurvesLuminance', MODE.luminance],
  ] as const;
  for (const [name, mode] of modes) {
    gpuTest(`${name} matches its CPU twin`, async (g) => {
      // `filmicToneCurvesHablePartial` takes x as it is and has a pole below 0: it is given x >= 0.
      const cases = mode === MODE.hablePartial ? forward.map((c) => ({ ...c, color: c.color.map(Math.abs) as Vec3 })) : forward;
      expectWithin(await compare(g, name, mode, cases));
    });
  }
  const inverses = [
    ['filmicToneCurvesReinhardExtendedInverse', MODE.reinhardExtendedInverse],
    ['filmicToneCurvesHableInverse', MODE.hableInverse],
    ['filmicToneCurvesPbrNeutralInverse', MODE.pbrNeutralInverse],
  ] as const;
  for (const [name, mode] of inverses) {
    gpuTest(`${name} matches its CPU twin on display values`, async (g) => {
      // PBR Neutral's inverse is steep near 1; its random set stays below 0.98.
      const cases = mode === MODE.pbrNeutralInverse ? display.map((c) => ({ ...c, color: c.color.map((v) => Math.min(v, 0.98)) as Vec3 })) : display;
      expectWithin(await compare(g, name, mode, cases, INVERSE));
    });
  }
});

// --- (c) edges -----------------------------------------------------------------------------------

describe('branch edges and clamps', () => {
  const edges: Vec3[] = [];
  for (const e of [-1e-4, -1e-6, 0, 1e-6, 1e-4]) {
    edges.push([0.08 + e, 0.5, 0.3], [0.04, 0.8 + e, 0.3], [0.08 + e, 0.8 + e, 0.08 + e], [0.2, 0.3, 0.76 + 0.04 + e]);
  }
  edges.push([0, 0, 0], [-1, -2, 3], [1e4, 1e4, 1e4], [1e4, 0, 0]);

  gpuTest('PBR Neutral at the offset and compression edges', async (g) => {
    expectWithin(await compare(g, 'filmicToneCurvesPbrNeutral edges', MODE.pbrNeutral, edges.map((c) => probeCase(c))));
  });

  gpuTest('the inverses clamp below 0 and above 1', async (g) => {
    const clamps = [probeCase([-0.5, 1.5, 1]), probeCase([0, 2, 0.5])];
    expectWithin(await compare(g, 'reinhardExtendedInverse clamps', MODE.reinhardExtendedInverse, clamps, INVERSE));
    expectWithin(await compare(g, 'hableInverse clamps', MODE.hableInverse, clamps, INVERSE));
    // At 1 and above, PBR Neutral's inverse must clamp to 0.9999, not divide by 1 - 1.
    expectWithin(await compare(g, 'pbrNeutralInverse clamps', MODE.pbrNeutralInverse, [probeCase([-0.5, 0.5, 0.2]), probeCase([0.9, 0.3, 0.1]), probeCase([1, 0.5, 0.2]), probeCase([1.3, 0.2, 0.1])], CLAMPED_TOP));
  });

  gpuTest('the extended Reinhard inverse keeps its relative precision near black, W = 4, 11.2 and 100', async (g) => {
    // The form (W^2 / 2)(y - 1 + sqrt(...)) loses every digit here in f32 (+43% at W = 4, y = 1e-6; negative at W = 11.2).
    const cases = [4, 11.2, 100].flatMap((white) => [1e-7, 1e-6, 1e-5, 1e-4, 1e-3].map((y) => probeCase([y, y, y], white)));
    expectWithin(await compare(g, 'reinhardExtendedInverse near black', MODE.reinhardExtendedInverse, cases, { relative: 1e-4, absolute: 1e-12 }));
  });

  gpuTest('the Hable inverse keeps its relative precision near black', async (g) => {
    // The root is taken in the form that does not cancel; the other form loses most digits here.
    const cases = [1e-7, 3e-7, 1e-6, 3e-6, 1e-5, 1e-4].map((y) => probeCase([y, y, y]));
    expectWithin(await compare(g, 'hableInverse near black', MODE.hableInverse, cases, { relative: 1e-3, absolute: 1e-12 }));
  });

  gpuTest('the Hable uniform reaches the shader member by member', async (g) => {
    const curve = filmicToneCurvesHableUniform({ shoulderStrength: 0.21, linearStrength: 0.43, linearAngle: 0.17, toeStrength: 0.31, toeNumerator: 0.011, toeDenominator: 0.27, whitePoint: 7.5, exposureBias: 1.25 });
    const texels = await runProbe(g, [probeCase([0, 0, 0], 4, curve), probeCase([0, 0, 0], 4, curve)], MODE.members);
    const members = [curve.shoulderStrength, curve.linearStrength, curve.linearAngle, curve.toeStrength, curve.toeNumerator, curve.toeDenominator, curve.whitePoint, curve.exposureBias];
    expect(Array.from(texels.subarray(0, 8))).toEqual(members.map(Math.fround));
  });
});

// --- (d) round trips -----------------------------------------------------------------------------

describe('round trips on the GPU', () => {
  gpuTest('inverse(curve(x)) returns x to 2e-4 for each invertible curve', async (g) => {
    const values: Vec3[] = Array.from({ length: 64 }, (_, i) => {
      const v = 2 ** (-6 + (8 * i) / 63);
      return [v, 0.6 * v, 0.15 * v];
    });
    const pairs = [
      [MODE.reinhardExtended, MODE.reinhardExtendedInverse, 12],
      [MODE.hable, MODE.hableInverse, 0],
      [MODE.pbrNeutral, MODE.pbrNeutralInverse, 0],
    ] as const;
    for (const [forward, inverse, white] of pairs) {
      const cases = values
        .filter((v) => (forward === MODE.reinhardExtended ? Math.max(...v) <= white : forward === MODE.hable ? Math.max(...v) <= 5.6 : true))
        .map((v) => probeCase(v, white || 4));
      const mapped = await runProbe(g, cases, forward);
      const back = await runProbe(
        g,
        cases.map((c, i) => ({ ...c, color: [mapped[i * 4]!, mapped[i * 4 + 1]!, mapped[i * 4 + 2]!] as Vec3 })),
        inverse,
      );
      cases.forEach((c, i) => {
        if (forward === MODE.pbrNeutral && Math.max(mapped[i * 4]!, mapped[i * 4 + 1]!, mapped[i * 4 + 2]!) > 0.995) return;
        for (let channel = 0; channel < 3; channel++) {
          const wanted = c.color[channel]!;
          expect(Math.abs(back[i * 4 + channel]! - wanted), `mode ${forward}, case ${i}, channel ${channel}`).toBeLessThanOrEqual(2e-4 * wanted + 2e-5);
        }
      });
    }
  });
});
