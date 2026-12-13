/**
 * `split-sum-ibl.wgsl` and its passes against the CPU twins (`split-sum-ibl.ts`) on the native adapter:
 *   (a) every function through `sample-probe.wgsl` on pseudo-random inputs (fixed seed) and the edges;
 *       pass when |gpu - cpu| <= 1e-6 + 2e-5 |cpu| (5e-5 + 1e-4 |cpu| for splitSumDfg, a sum of 256
 *       samples, whose nv and roughness are clamped like the shader's; exact for the Hammersley points);
 *   (b) the DFG table of `createSplitSumIbl` (16 x 16, 256 samples) against `splitSumDfgCpu` at the texel
 *       centres; pass within the rgba16float rounding, 1e-4 + 1e-3 |cpu|;
 *   (c) the prefiltered environment: a constant environment stays constant at every level (1e-3), level 0
 *       is the environment itself (1e-3), and a smooth environment stays within 0.02 of
 *       `splitSumPrefilterCpu` on the function. That bound is not derived: it is a regression bound at
 *       about 1.4 times the measured worst (1.47e-2 at level 3, an 8 x 4 image of the box-filtered mips);
 *   (d) filtered importance sampling itself: every level of a map with a small bright light against
 *       `splitSumPrefilterFilteredCpu`, the CPU twin of the pass, within 1e-2 + 1e-2 |cpu|.
 * The CPU gets the f32-rounded inputs the shader gets. Skipped with a message when no native adapter can
 * be acquired, failed instead in the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init, texture } from 'vgpu/node';

import { shEquirectDirectionCpu } from '../sh-irradiance/sh-irradiance';
import {
  createSplitSumIbl,
  splitSumDfgCpu,
  splitSumHammersleyCpu,
  splitSumLevelCpu,
  splitSumPrefilterCpu,
  splitSumPrefilterFilteredCpu,
  splitSumSampleLevelCpu,
  splitSumSpecularCpu,
  splitSumTexelSolidAngleCpu,
  type Vec3,
} from './split-sum-ibl';
import {
  DEFAULT_CASE,
  MODE_DFG,
  MODE_DFG_UV,
  MODE_FRAME,
  MODE_HAMMERSLEY,
  MODE_LEVEL,
  MODE_SAMPLE_LEVEL,
  MODE_SPECULAR,
  MODE_TEXEL_SOLID_ANGLE,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of split-sum-ibl were skipped, not run`);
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

function frameCpu(n: Vec3): Vec3 {
  const up: Vec3 = Math.abs(n[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0];
  const c: Vec3 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const len = Math.hypot(...c);
  const t: Vec3 = [c[0] / len, c[1] / len, c[2] / len];
  const b: Vec3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  return [0, 1, 2].map((k) => t[k]! * 0.3 + b[k]! * 0.5 + n[k]! * 0.81) as Vec3;
}

function cases(seed: number): ProbeCase[] {
  const next = random(seed);
  const list = Array.from({ length: 128 }, (): ProbeCase => {
    const sampleCount = 256;
    return {
      ...DEFAULT_CASE,
      prefiltered: [next() * 4, next() * 4, next() * 4],
      nv: 0.02 + 0.98 * next(),
      f0: [next(), next(), next()],
      roughness: next(),
      normal: unit(next),
      pdf: 10 ** (next() * 6 - 3),
      dfg: [next(), next() * 0.2],
      sampleCount,
      levels: 2 + Math.floor(next() * 8),
      index: Math.floor(next() * sampleCount),
      texels: 10 ** (next() * 6 - 7),
    };
  });
  const edges: ProbeCase[] = [
    { ...DEFAULT_CASE, nv: 1, roughness: 0, sampleCount: 256 },
    { ...DEFAULT_CASE, nv: 1, roughness: 1, sampleCount: 256 },
    { ...DEFAULT_CASE, nv: 0.02, roughness: 1, sampleCount: 256 },
    { ...DEFAULT_CASE, nv: 1.2, roughness: -0.3, normal: [0, -1, 0] },
    { ...DEFAULT_CASE, normal: [0, 0.9995, 0.0316], roughness: 1.5 },
  ];
  return [...list, ...edges];
}

const FUNCTIONS = [
  { name: 'splitSumDfg', mode: MODE_DFG, channels: 2, absolute: 5e-5, relative: 1e-4, cpu: (c: ProbeCase) => splitSumDfgCpu(Math.min(c.nv, 1), Math.min(Math.max(c.roughness, 0), 1), c.sampleCount) },
  { name: 'splitSumHammersley', mode: MODE_HAMMERSLEY, channels: 2, absolute: 0, relative: 1e-7, cpu: (c: ProbeCase) => splitSumHammersleyCpu(c.index, c.sampleCount) },
  { name: 'splitSumSpecular', mode: MODE_SPECULAR, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => splitSumSpecularCpu(c.prefiltered, c.dfg, c.f0) },
  { name: 'splitSumLevel', mode: MODE_LEVEL, channels: 1, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => [splitSumLevelCpu(c.roughness, c.levels)] },
  { name: 'splitSumSampleLevel', mode: MODE_SAMPLE_LEVEL, channels: 1, absolute: 1e-5, relative: 2e-5, cpu: (c: ProbeCase) => [splitSumSampleLevelCpu(c.pdf, c.sampleCount, c.texels)] },
  { name: 'splitSumFrame', mode: MODE_FRAME, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => frameCpu(c.normal) },
  {
    name: 'splitSumTexelSolidAngle',
    mode: MODE_TEXEL_SOLID_ANGLE,
    channels: 1,
    absolute: 0,
    relative: 2e-5,
    // dfg holds a map size here: width 16..2048, height half of it.
    cpu: (c: ProbeCase) => [splitSumTexelSolidAngleCpu(c.normal, c.dfg[0], c.dfg[1])],
  },
  { name: 'splitSumDfgUv', mode: MODE_DFG_UV, channels: 2, absolute: 0, relative: 1e-7, cpu: (c: ProbeCase) => [Math.min(Math.max(c.nv, 0), 1), Math.min(Math.max(c.roughness, 0), 1)] },
] as const;

/** IEEE half of a non-negative normal number (round to nearest), enough for test radiance in 1e-4..60000. */
function toHalf(x: number): number {
  if (x === 0) return 0;
  const exponent = Math.floor(Math.log2(x));
  const mantissa = Math.round((x / 2 ** exponent - 1) * 1024);
  return mantissa === 1024 ? ((exponent + 16) << 10) : ((exponent + 15) << 10) | mantissa;
}

function fromHalf(h: number): number {
  return h === 0 ? 0 : 2 ** ((h >> 10) - 15) * (1 + (h & 1023) / 1024);
}

/** An equirectangular rgba16float texture of a radiance function. */
function environmentTexture(g: NodeGpu, width: number, height: number, radiance: (d: Vec3) => Vec3) {
  const pixels = new Float32Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      pixels.set([...radiance(shEquirectDirectionCpu((column + 0.5) / width, (row + 0.5) / height)), 1], (row * width + column) * 4);
    }
  }
  // rgba16float: the source pass samples it with a linear filter. The CPU compares with the rounded values.
  const halves = new Uint16Array(pixels.length);
  pixels.forEach((x, i) => {
    halves[i] = toHalf(x);
    pixels[i] = fromHalf(halves[i]!);
  });
  const environment = texture(g, { kind: '2d', size: [width, height], format: 'rgba16float', usage: ['texture_binding', 'copy_dst'] });
  g.gpu.queue.writeTexture({ texture: environment.gpu }, halves, { bytesPerRow: width * 8 }, [width, height, 1]);
  return { environment, pixels };
}

describe('split-sum-ibl on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the edges match the CPU twin`, async (g) => {
      const list = cases(0x5b1 + fn.mode).map((c, i) => (fn.mode === MODE_TEXEL_SOLID_ANGLE ? { ...c, dfg: [16 * 2 ** (i % 8), 8 * 2 ** (i % 8)] as [number, number] } : c));
      const results = await runProbe(g, list, fn.mode);
      let worst = 0;
      let use = 0;
      let largest = 0;
      list.forEach((original, i) => {
        const want = fn.cpu(roundedCase(original));
        for (let k = 0; k < fn.channels; k++) {
          const got = results[i]![k]!;
          expect(Number.isFinite(got), `${fn.name} case ${i}`).toBe(true);
          const error = Math.abs(got - want[k]!);
          worst = Math.max(worst, error);
          const bound = fn.absolute + fn.relative * Math.abs(want[k]!);
          use = Math.max(use, bound === 0 ? (error === 0 ? 0 : Infinity) : error / bound);
          largest = Math.max(largest, Math.abs(want[k]!));
        }
      });
      console.info(`[split-sum-ibl gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }

  gpuTest('the DFG table matches splitSumDfgCpu at its texel centres', async (g) => {
    const { environment } = environmentTexture(g, 32, 16, () => [1, 1, 1]);
    const ibl = await createSplitSumIbl(g, { size: 32, levels: 3, samples: 8, dfgSize: 16, dfgSamples: 256 });
    try {
      frame(g, (current) => ibl.encode(current, environment));
      const floats = await ibl.dfg.readFloats({ mipLevel: 0, region: 'all' });
      let worst = 0;
      let use = 0;
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 16; i++) {
          const want = splitSumDfgCpu(Math.fround((i + 0.5) / 16), Math.fround((j + 0.5) / 16), 256);
          for (let k = 0; k < 2; k++) {
            const error = Math.abs(floats[(j * 16 + i) * 4 + k]! - want[k]!);
            worst = Math.max(worst, error);
            use = Math.max(use, error / (1e-4 + 1e-3 * Math.abs(want[k]!)));
          }
        }
      }
      console.info(`[split-sum-ibl gpu] DFG table: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)}`);
      expect(use).toBeLessThanOrEqual(1);
    } finally {
      ibl.dispose();
      environment.destroy();
    }
  });

  gpuTest('the prefiltered levels: constant stays constant, level 0 is the environment, a smooth one matches the CPU estimator', async (g) => {
    const width = 64;
    const height = 32;
    const smooth = (d: Vec3): Vec3 => [0.6 + 0.3 * d[1] + 0.2 * d[0], 0.5 + 0.2 * d[2] - 0.1 * d[1] * d[0], 0.4 + 0.35 * d[1] * d[1]];
    const environments: [string, (d: Vec3) => Vec3][] = [
      ['constant', () => [0.7, 0.4, 0.2]],
      ['smooth', smooth],
    ];
    for (const [label, radiance] of environments) {
      const { environment, pixels } = environmentTexture(g, width, height, radiance);
      const ibl = await createSplitSumIbl(g, { size: width, levels: 4, samples: 256, dfgSize: 4, dfgSamples: 4 });
      try {
        frame(g, (current) => ibl.encode(current, environment));
        for (let level = 0; level < ibl.levels; level++) {
          const w = width >> level;
          const h = height >> level;
          const floats = await ibl.prefiltered.readFloats({ mipLevel: level, region: 'all' });
          let worst = 0;
          for (let row = 0; row < h; row++) {
            for (let column = 0; column < w; column++) {
              const d = shEquirectDirectionCpu((column + 0.5) / w, (row + 0.5) / h);
              const want =
                label === 'constant'
                  ? radiance(d)
                  : level === 0
                    ? ([0, 1, 2].map((k) => pixels[(row * width + column) * 4 + k]!) as Vec3)
                    : splitSumPrefilterCpu(radiance, d, level / (ibl.levels - 1), 256);
              for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(floats[(row * w + column) * 4 + k]! - want[k]!));
            }
          }
          const bound = label === 'constant' || level === 0 ? 1e-3 : 0.02;
          console.info(`[split-sum-ibl gpu] prefiltered ${label} level ${level}: worst |gpu - cpu| = ${worst.toExponential(2)} (bound ${bound})`);
          expect(worst, `${label} level ${level}`).toBeLessThanOrEqual(bound);
        }
      } finally {
        ibl.dispose();
        environment.destroy();
      }
    }
  });

  gpuTest('filtered importance sampling: with a small bright light, every level matches the CPU twin of the filtered prefilter', async (g) => {
    // A disc of angular radius 0.2 rad and radiance 40 on a dim background, where reading the wrong mip
    // shows at once. The twin (splitSumPrefilterFilteredCpu) builds the same box mips and reads them
    // trilinearly at the contract's level. Bound: 1e-2 + 1e-2 |cpu| (half-float mips and the GPU's
    // filtering weights). Also printed, not asserted: the error of both against a dense integral of the
    // map, which is the bias filtered importance sampling trades for less aliasing.
    const width = 64;
    const height = 32;
    const centre: Vec3 = [0.6, 0.48, -0.64];
    const radiance = (d: Vec3): Vec3 => {
      const c = d[0] * centre[0] + d[1] * centre[1] + d[2] * centre[2];
      const inside = 1 - Math.min(Math.max((Math.acos(Math.min(c, 1)) - 0.17) / 0.06, 0), 1);
      return [0.05 + 40 * inside, 0.05 + 36 * inside, 0.05 + 30 * inside];
    };
    const { environment, pixels } = environmentTexture(g, width, height, radiance);
    const ibl = await createSplitSumIbl(g, { size: width, levels: 4, samples: 64, dfgSize: 4, dfgSamples: 4 });
    try {
      frame(g, (current) => ibl.encode(current, environment));
      for (const level of [1, 2, 3]) {
        const w = width >> level;
        const h = height >> level;
        const roughness = level / 3;
        const floats = await ibl.prefiltered.readFloats({ mipLevel: level, region: 'all' });
        let worst = 0;
        let use = 0;
        let largest = 0;
        for (let row = 0; row < h; row++) {
          for (let column = 0; column < w; column++) {
            const d = shEquirectDirectionCpu((column + 0.5) / w, (row + 0.5) / h);
            const want = splitSumPrefilterFilteredCpu(pixels, width, height, d, roughness, 64);
            for (let k = 0; k < 3; k++) {
              const error = Math.abs(floats[(row * w + column) * 4 + k]! - want[k]!);
              worst = Math.max(worst, error);
              use = Math.max(use, error / (1e-2 + 1e-2 * Math.abs(want[k]!)));
              largest = Math.max(largest, Math.abs(want[k]!));
            }
          }
        }
        console.info(`[split-sum-ibl gpu] filtered prefilter level ${level}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)}, largest ${largest.toPrecision(4)}`);
        expect(use, `level ${level}`).toBeLessThanOrEqual(1);
        expect(largest).toBeGreaterThan(1);
      }
    } finally {
      ibl.dispose();
      environment.destroy();
    }
  });
});
