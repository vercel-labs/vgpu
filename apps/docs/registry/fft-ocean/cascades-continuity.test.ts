/**
 * Continuity of energy at the band edges of the cascades (`meta.ts` `derivation.equations`), computed from the options the
 * three fields actually received: the `sim` uniform that each field's spectrum kernel is given, recorded on the
 * mock adapter. The energy per unit area of wave numbers of field `i` is
 * `D_i(k) = amplitude_i * P_1(k) * (patchSizes[i] / (2 pi))^2`, with `P_1` the Phillips formula of `meta.ts` for
 * amplitude 1 (`reference.ts`); at the edge between two bands the two fields must agree.
 */
import { describe, expect, it, vi } from 'vitest';
import { frame, init } from 'vgpu/mock';

import { energyDensity, type ReferenceOptions } from './reference';

interface Sim {
  windDir: [number, number];
  windSpeed: number;
  amplitude: number;
  patchSize: number;
  band: [number, number];
  smallWaveCutoff: number;
  seed: number;
}

// `createFftOcean` imports `compute` from 'vgpu'. Wrap it to keep the `sim` value of every spectrum kernel,
// at creation and through `set`, which is what the shader would read at the next dispatch.
const kernels = vi.hoisted(() => ({ sims: [] as { sim: Record<string, unknown> }[] }));

vi.mock('vgpu', async (importOriginal) => {
  const original = await importOriginal<typeof import('vgpu')>();
  const recordingCompute: typeof original.compute = (gpu, shader, options) => {
    const created = original.compute(gpu, shader, options);
    if (options?.label === 'fft-ocean-init') {
      const record = { sim: { ...((options.set as { sim?: Record<string, unknown> } | undefined)?.sim ?? {}) } };
      kernels.sims.push(record);
      const originalSet = created.set.bind(created) as (values: Record<string, unknown>) => unknown;
      (created as { set: unknown }).set = (values: Record<string, unknown>) => {
        if (values.sim) record.sim = { ...record.sim, ...(values.sim as Record<string, unknown>) };
        return originalSet(values);
      };
    }
    return created;
  };
  return { ...original, compute: recordingCompute };
});

import { createFftOceanCascades, type FftOceanCascadesOptions } from './fft-ocean';

/** The options of a field as its spectrum kernel received them, in the convention of `reference.ts`. */
function received(record: { sim: Record<string, unknown> }): ReferenceOptions & { seed: number; band: [number, number] } {
  const sim = record.sim as unknown as Sim;
  return {
    // The wiring sends the negated direction; `windDirection` is where the waves go.
    windDirection: [-sim.windDir[0], -sim.windDir[1]],
    windSpeed: sim.windSpeed,
    amplitude: sim.amplitude,
    patchSize: sim.patchSize,
    band: [sim.band[0], sim.band[1] >= 1e30 ? Infinity : sim.band[1]],
    smallWaveCutoff: sim.smallWaveCutoff,
    seed: sim.seed,
  };
}

/** Creates the cascades on the mock adapter and returns the options of the three fields, after an `encode` that applies pending changes. */
async function create(options: FftOceanCascadesOptions) {
  kernels.sims.length = 0;
  const gpu = await init();
  const sea = await createFftOceanCascades(gpu, options);
  const records = [...kernels.sims];
  expect(records).toHaveLength(3);
  return {
    gpu,
    sea,
    fields: () => records.map(received),
    /** `set` takes effect at the next `encode`, which hands the new `sim` to the kernel. */
    apply: (change: FftOceanCascadesOptions) => {
      sea.set(change);
      frame(gpu, (current) => sea.encode(current, 0));
    },
    dispose: () => {
      sea.dispose();
      gpu.dispose();
    },
  };
}

const relativeGap = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));

/** D_i at the edge each neighbour reports, for both edges. */
function densities(fields: ReturnType<typeof received>[]) {
  return [1, 2].map((edgeIndex) => {
    const below = fields[edgeIndex - 1]!;
    const above = fields[edgeIndex]!;
    const kBelow = below.band[1];
    const kAbove = above.band[0];
    return { kBelow, kAbove, below: energyDensity(below, kBelow), above: energyDensity(above, kAbove) };
  });
}

function expectContinuous(label: string, fields: ReturnType<typeof received>[]): void {
  for (const [index, edge] of densities(fields).entries()) {
    console.info(`fft-ocean cascades ${label}, edge b_${index + 1} = ${edge.kBelow.toFixed(5)}: D_${index}(b) = ${edge.below.toExponential(6)}, D_${index + 1}(b) = ${edge.above.toExponential(6)} (gap ${relativeGap(edge.below, edge.above).toExponential(1)})`);
    expect(edge.kAbove, `the band of field ${index + 1} starts where the band of field ${index} ends`).toBe(edge.kBelow);
    expect(edge.below).toBeGreaterThan(0);
    expect(relativeGap(edge.below, edge.above), `${label}: D_${index}(b_${index + 1}) against D_${index + 1}(b_${index + 1})`).toBeLessThan(1e-6);
  }
}

describe('continuity of energy at the band edges of the cascades, from the options the fields received', () => {
  it('the worked values of the contract: amplitudes, seeds, bands, cutoff', async () => {
    const { sea, fields, dispose } = await create({ smallWaveCutoff: 0.0175 });
    try {
      const [a, b, c] = fields();
      expect(sea.patchSizes).toEqual([265, 43, 7]);
      expect([a!.patchSize, b!.patchSize, c!.patchSize]).toEqual([265, 43, 7]);
      expect(relativeGap(a!.amplitude, 4)).toBeLessThan(1e-9);
      expect(relativeGap(b!.amplitude, 151.919957)).toBeLessThan(1e-8);
      expect(relativeGap(c!.amplitude, 5732.653061)).toBeLessThan(1e-9);
      expect([a!.seed, b!.seed, c!.seed]).toEqual([0, 1, 2]);
      expect(a!.band[0]).toBe(0);
      expect(relativeGap(a!.band[1], 0.94978)).toBeLessThan(1e-5);
      expect(relativeGap(b!.band[0], 0.94978)).toBeLessThan(1e-5);
      expect(relativeGap(b!.band[1], 5.83439)).toBeLessThan(1e-5);
      expect(relativeGap(c!.band[0], 5.83439)).toBeLessThan(1e-5);
      expect(c!.band[1]).toBe(Infinity);
      for (const field of [a!, b!, c!]) expect(field.smallWaveCutoff).toBe(0.0175);
      // Patch 0 is used up to 40.06 cells, patch 1 up to 39.93; the small-wave factor at b_2 is 0.990 and at 128 pi / 7 0.364.
      expect(Math.abs((a!.band[1] * 265) / (2 * Math.PI) - 40.06)).toBeLessThan(0.01);
      expect(Math.abs((b!.band[1] * 43) / (2 * Math.PI) - 39.93)).toBeLessThan(0.01);
      expect(Math.abs(Math.exp(-((b!.band[1] * 0.0175) ** 2)) - 0.99)).toBeLessThan(0.001);
      expect(Math.abs(Math.exp(-((((128 * Math.PI) / 7) * 0.0175) ** 2)) - 0.364)).toBeLessThan(0.001);
    } finally {
      dispose();
    }
  });

  it('defaults: D_0(b_1) = D_1(b_1) and D_1(b_2) = D_2(b_2) within 1e-6', async () => {
    const { fields, dispose } = await create({});
    try {
      const all = fields();
      // The default cutoff follows the smallest patch: 7 / 400.
      for (const field of all) expect(field.smallWaveCutoff).toBeCloseTo(0.0175, 12);
      expectContinuous('defaults [265, 43, 7]', all);
    } finally {
      dispose();
    }
  });

  it('other patch sizes, wind speed, wind direction, amplitude and cutoff', async () => {
    const { fields, dispose } = await create({ patchSizes: [243, 81, 27], windSpeed: 15, windDirection: [0.3, -1], amplitude: 2, smallWaveCutoff: 0.05 });
    try {
      expectContinuous('[243, 81, 27], wind 15 m/s towards (0.3, -1), amplitude 2, cutoff 0.05', fields());
    } finally {
      dispose();
    }
  });

  it('after set(...) of every option the fields still agree at the edges', async () => {
    const { fields, apply, dispose } = await create({});
    try {
      apply({ patchSizes: [200, 50, 12], windSpeed: 18, windDirection: [-0.5, 1], amplitude: 7, smallWaveCutoff: 0.03 });
      const all = fields();
      expect(all.map((field) => field.patchSize)).toEqual([200, 50, 12]);
      for (const field of all) {
        expect(field.windSpeed).toBe(18);
        expect(field.smallWaveCutoff).toBe(0.03);
      }
      expectContinuous('after set to [200, 50, 12]', all);
      // A cutoff that was given stays when only the patch sizes change.
      apply({ patchSizes: [265, 43, 7] });
      for (const field of fields()) expect(field.smallWaveCutoff).toBe(0.03);
      expectContinuous('after set back to [265, 43, 7]', fields());
    } finally {
      dispose();
    }
  });

  it('is not trivially true: an amplitude without the (265 / patch)^2 factor puts the two sides apart', async () => {
    const { fields, dispose } = await create({});
    try {
      const all = fields();
      const broken = all.map((field) => ({ ...field, amplitude: 4 }));
      for (const edge of densities(broken)) expect(relativeGap(edge.below, edge.above)).toBeGreaterThan(0.9);
      // A band edge taken from the wrong patch (13 pi / patchSizes[i - 1]) moves the edge, and with it the densities.
      const shifted = all.map((field, i) => (i === 1 ? { ...field, band: [(13 * Math.PI) / 265, field.band[1]] as [number, number] } : field));
      expect(relativeGap(densities(shifted)[0]!.below, densities(shifted)[0]!.above)).toBeGreaterThan(1e-3);
    } finally {
      dispose();
    }
  });

  it('a wave number belongs to exactly one cascade: the bands tile [0, Infinity)', async () => {
    const { fields, dispose } = await create({ patchSizes: [300, 90, 20] });
    try {
      const bands = fields().map((field) => field.band);
      expect(bands[0]![0]).toBe(0);
      expect(bands[0]![1]).toBe(bands[1]![0]);
      expect(bands[1]![1]).toBe(bands[2]![0]);
      expect(bands[2]![1]).toBe(Infinity);
      for (const [lo, hi] of bands) expect(hi).toBeGreaterThan(lo);
    } finally {
      dispose();
    }
  });
});
