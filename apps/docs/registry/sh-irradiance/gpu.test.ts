/**
 * `sh-irradiance.wgsl` and the projection pass against the CPU twins (`sh-irradiance.ts`) on the
 * native adapter:
 *   (a) every function through `sample-probe.wgsl` on 256 pseudo-random directions (fixed seed) with
 *       random coefficients, plus the axes; pass when |gpu - cpu| <= 1e-6 + 2e-5 |cpu| (|cpu| at least
 *       3 for the sums of nine terms; 1e-4 for the uv (acos and atan2 keep fewer digits on the
 *       software adapter of CI), 1e-4 |cpu| for the solid angle, whose sines
 *       of small f32 angles keep fewer digits);
 *   (b) the projection pass on a 128 x 64 rgba32float environment against `shProjectCpu` of the same
 *       f32 texels; pass when every coefficient is within 1e-5 of the largest;
 *   (c) the worked value: a constant environment of radiance 1 projects to L00 = sqrt(4 pi) and gives
 *       E = pi;
 *   (d) one bright texel in the last row and column, the last one the pass reads, alone.
 * The CPU gets the f32-rounded inputs the shader gets. Skipped with a message when no native adapter
 * can be acquired, failed instead in the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init, texture } from 'vgpu/node';

import {
  createShProjection,
  shBasis9Cpu,
  shEquirectDirectionCpu,
  shEquirectUvCpu,
  shIrradianceCpu,
  shProjectCpu,
  shRadianceCpu,
  type ShCoefficients,
  type Vec3,
} from './sh-irradiance';
import {
  DEFAULT_CASE,
  MODE_BASIS_0,
  MODE_BASIS_1,
  MODE_BASIS_2,
  MODE_EQUIRECT_DIRECTION,
  MODE_EQUIRECT_UV,
  MODE_IRRADIANCE,
  MODE_RADIANCE,
  MODE_SOLID_ANGLE,
  roundedCase,
  roundedCoefficients,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

const ABSOLUTE = 1e-6;
const RELATIVE = 2e-5;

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
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of sh-irradiance were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function unit(next: () => number): Vec3 {
  const z = next() * 2 - 1;
  const phi = next() * 2 * Math.PI;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

const AXES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function cases(seed: number): ProbeCase[] {
  const next = random(seed);
  const list = Array.from({ length: 256 }, (): ProbeCase => {
    const height = 2 + Math.floor(next() * 1000);
    return { direction: unit(next), uv: [next(), next()], row: Math.floor(next() * height), size: [1 + Math.floor(next() * 2000), height] };
  });
  return [...list, ...AXES.map((direction) => ({ ...DEFAULT_CASE, direction }))];
}

function coefficients(seed: number): ShCoefficients {
  const next = random(seed);
  return Array.from({ length: 9 }, (): Vec3 => [next() * 4 - 1, next() * 4 - 1, next() * 4 - 1]);
}

const solidAngleCpu = (row: number, [width, height]: [number, number]) =>
  ((2 * Math.PI) / width) * (Math.cos((Math.PI * row) / height) - Math.cos((Math.PI * (row + 1)) / height));

const FUNCTIONS = [
  { name: 'shBasis9 [0..2]', mode: MODE_BASIS_0, channels: 3, scale: 1, cpu: (c: ProbeCase) => shBasis9Cpu(c.direction).slice(0, 3) },
  { name: 'shBasis9 [3..5]', mode: MODE_BASIS_1, channels: 3, scale: 1, cpu: (c: ProbeCase) => shBasis9Cpu(c.direction).slice(3, 6) },
  { name: 'shBasis9 [6..8]', mode: MODE_BASIS_2, channels: 3, scale: 1, cpu: (c: ProbeCase) => shBasis9Cpu(c.direction).slice(6, 9) },
  { name: 'shIrradiance', mode: MODE_IRRADIANCE, channels: 3, scale: 3, cpu: (c: ProbeCase, sh: ShCoefficients) => shIrradianceCpu(sh, c.direction) },
  { name: 'shRadiance', mode: MODE_RADIANCE, channels: 3, scale: 3, cpu: (c: ProbeCase, sh: ShCoefficients) => shRadianceCpu(sh, c.direction) },
  { name: 'shEquirectDirection', mode: MODE_EQUIRECT_DIRECTION, channels: 3, scale: 1, cpu: (c: ProbeCase) => shEquirectDirectionCpu(c.uv[0], c.uv[1]) },
  { name: 'shEquirectUv', mode: MODE_EQUIRECT_UV, channels: 2, scale: 1, cpu: (c: ProbeCase) => shEquirectUvCpu(c.direction) },
  { name: 'shEquirectTexelSolidAngle', mode: MODE_SOLID_ANGLE, channels: 1, scale: 0, cpu: (c: ProbeCase) => [solidAngleCpu(c.row, c.size)] },
] as const;

describe('sh-irradiance on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the axes match the CPU twin`, async (g) => {
      const list = cases(0x5a1 + fn.mode);
      const sh = roundedCoefficients(coefficients(0x7c3 + fn.mode));
      const results = await runProbe(g, list, fn.mode, sh);
      let worst = 0;
      let use = 0;
      let largest = 0;
      list.forEach((original, i) => {
        const c = roundedCase(original);
        const want = fn.cpu(c, sh);
        for (let k = 0; k < fn.channels; k++) {
          const got = results[i]![k]!;
          expect(Number.isFinite(got), `${fn.name} case ${i}`).toBe(true);
          const error = Math.abs(got - want[k]!);
          // Sums over nine terms of size up to 3: the tolerance follows the terms, not the result.
          // The solid angle is checked relatively, the uv near the seam u = 0 / 1 modulo 1.
          const wrapped = fn.mode === MODE_EQUIRECT_UV && k === 0 ? Math.min(error, Math.abs(error - 1)) : error;
          const size = fn.scale === 0 ? Math.abs(want[k]!) : Math.max(Math.abs(want[k]!), fn.scale);
          worst = Math.max(worst, wrapped);
          use = Math.max(use, wrapped / ((fn.scale === 0 ? 0 : ABSOLUTE) + (fn.mode === MODE_EQUIRECT_UV ? 1e-4 : fn.mode === MODE_SOLID_ANGLE ? 1e-4 : RELATIVE) * size));
          largest = Math.max(largest, Math.abs(want[k]!));
        }
      });
      console.info(`[sh-irradiance gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }

  gpuTest('the projection pass matches shProjectCpu on a 128 x 64 environment, and a constant one gives L00 = sqrt(4 pi)', async (g) => {
    const width = 128;
    const height = 64;
    const radiance = (d: Vec3): Vec3 => {
      const sun = Math.max(0, 0.3 * d[0] + 0.8 * d[1] - 0.52 * d[2]) ** 24 * 30;
      return [0.2 + 0.4 * Math.max(d[1], 0) + sun, 0.3 + 0.5 * Math.max(d[1], 0) + 0.8 * sun, 0.15 + 0.9 * Math.max(d[1], 0) + 0.6 * sun];
    };
    for (const [label, fill] of [
      ['environment', radiance],
      ['constant 1', (): Vec3 => [1, 1, 1]],
      ['one bright texel in the last row', null],
    ] as const) {
      const pixels = new Float32Array(width * height * 4);
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          pixels.set(fill ? [...fill(shEquirectDirectionCpu((column + 0.5) / width, (row + 0.5) / height)), 1] : [0, 0, 0, 1], (row * width + column) * 4);
        }
      }
      // The last texel read (bottom row, last column) alone: a pass that skips any texel returns zeros.
      if (!fill) pixels.set([1e4, 2e4, 3e4, 1], ((height - 1) * width + width - 1) * 4);
      const environment = texture(g, { kind: '2d', size: [width, height], format: 'rgba32float', usage: ['texture_binding', 'copy_dst'] });
      g.gpu.queue.writeTexture({ texture: environment.gpu }, pixels, { bytesPerRow: width * 16 }, [width, height, 1]);
      const projection = await createShProjection(g);
      try {
        frame(g, (current) => projection.encode(current, environment));
        const got = await projection.read();
        const want = shProjectCpu(pixels, width, height);
        const largest = Math.max(...want.flat().map(Math.abs));
        const worst = Math.max(...got.flatMap((c, i) => c.map((x, k) => Math.abs(x - want[i]![k]!))));
        console.info(`[sh-irradiance gpu] projection (${label}): worst |gpu - cpu| = ${worst.toExponential(2)}, largest ${largest.toPrecision(4)}`);
        expect(worst).toBeLessThanOrEqual(1e-5 * largest);
        if (label === 'constant 1') {
          expect(got[0]![0]).toBeCloseTo(Math.sqrt(4 * Math.PI), 4);
          const [e] = await runProbe(g, [{ ...DEFAULT_CASE, direction: [0, 1, 0] }], MODE_IRRADIANCE, got);
          expect(e![0]).toBeCloseTo(Math.PI, 3);
        }
      } finally {
        projection.dispose();
        environment.destroy();
      }
    }
  });
});
