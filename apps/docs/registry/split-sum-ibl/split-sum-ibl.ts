/**
 * Image-based specular lighting by the split sum (Karis, "Real Shading in Unreal Engine 4", SIGGRAPH
 * 2013 course notes): the factory that bakes the DFG table and the prefiltered environment, and the CPU
 * twins of `split-sum-ibl.wgsl`. Doubles.
 *
 * `createSplitSumIbl(gpu, options)` owns three textures:
 *
 *   dfg          dfgSize x dfgSize rgba16float, (A, B) in rg over (nv, roughness); baked by the first encode
 *   base         size x size/2 rgba16float, one mip: the caller's environment, resampled
 *   source       size x size/2 rgba16float with a full mip chain, each level the box mean of `base`
 *   prefiltered  size x size/2 rgba16float, `levels` mips; level k is roughness k / (levels - 1)
 *
 * `encode(frame, environment)` adds one compute pass: the DFG table the first time, then the resample, one
 * dispatch per source level (each reading `base`) and one per prefiltered level. It never submits,
 * presents or reads the clock.
 *
 * The CPU twins follow the contract: `splitSumDfgCpu` is the same visible-normal estimator as the shader
 * (with the GGX twins of ggx-microfacet-brdf and ggx-vndf-sampling); `splitSumDfgQuadratureCpu` is an
 * independent integral of the same albedo, sampled by D instead, used to check both.
 */
import { compute, sampler, texture, type Compute, type Frame, type Gpu, type Target, type Texture } from 'vgpu';

import { ggxDistributionCpu, ggxSmithG1Cpu, ggxVisibilityCpu } from '../ggx-microfacet-brdf/ggx-microfacet-brdf';
import { ggxSampleVisibleNormalCpu } from '../ggx-vndf-sampling/ggx-vndf-sampling';
import dfgShader from './passes/dfg-table.wgsl';
import downsampleShader from './passes/downsample.wgsl';
import prefilterShader from './passes/prefilter.wgsl';
import sourceShader from './passes/source.wgsl';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function finite(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(fn, `${name} must be a finite number, got ${String(value)}.`);
  return value;
}

function count(fn: string, name: string, value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    fail(fn, `${name} must be an integer from ${min} to ${max}, got ${String(value)}.`);
  }
  return value as number;
}

/** The i-th of n Hammersley points: (i / n, the 32 bits of i reversed as a fraction). */
export function splitSumHammersleyCpu(i: number, n: number): Vec2 {
  count('splitSumHammersleyCpu', 'n', n, 1, 2 ** 31);
  count('splitSumHammersleyCpu', 'i', i, 0, n - 1);
  let bits = i >>> 0;
  let reversed = 0;
  for (let k = 0; k < 32; k++) {
    reversed = (reversed * 2 + (bits & 1)) >>> 0;
    bits >>>= 1;
  }
  return [i / n, reversed / 2 ** 32];
}

/** The DFG pair (A, B) by the shader's estimator: visible-normal samples, weight G2 / G1, Fresnel split. */
export function splitSumDfgCpu(nv: number, roughness: number, sampleCount: number): Vec2 {
  const fn = 'splitSumDfgCpu';
  const c = finite(fn, 'nv', nv);
  if (c <= 0 || c > 1) fail(fn, `nv must be above 0 and at most 1, got ${c}.`);
  const r = finite(fn, 'roughness', roughness);
  if (r < 0 || r > 1) fail(fn, `roughness must be from 0 to 1, got ${r}.`);
  const n = count(fn, 'sampleCount', sampleCount, 1, 1 << 20);
  const alpha = r * r;
  const v: Vec3 = [Math.sqrt(1 - c * c), 0, c];
  const g1 = alpha > 0 ? ggxSmithG1Cpu(c, alpha) : 1;
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    const h = alpha > 0 ? ggxSampleVisibleNormalCpu(v, [alpha, alpha], splitSumHammersleyCpu(i, n)) : ([0, 0, 1] as Vec3);
    const vh = v[0] * h[0] + v[1] * h[1] + v[2] * h[2];
    const lz = 2 * vh * h[2] - v[2];
    if (lz <= 0) continue;
    const g2 = alpha > 0 ? ggxVisibilityCpu(c, lz, alpha) * 4 * lz * c : 1;
    const w = g2 / g1;
    const fc = (1 - Math.min(Math.max(vh, 0), 1)) ** 5;
    a += (1 - fc) * w;
    b += fc * w;
  }
  return [a / n, b / n];
}

/**
 * The DFG pair as an integral over the half vector, sampled in proportion to D cos(theta_h) on a
 * `grid` x `grid` midpoint grid (theta_h = atan(alpha sqrt(t / (1 - t)))): an estimator independent of
 * the visible-normal one. Each sample adds F_split D Vis nl / pdf(l), pdf(l) = D nh / (4 vh).
 */
export function splitSumDfgQuadratureCpu(nv: number, roughness: number, grid = 256): Vec2 {
  const fn = 'splitSumDfgQuadratureCpu';
  const c = finite(fn, 'nv', nv);
  if (c <= 0 || c > 1) fail(fn, `nv must be above 0 and at most 1, got ${c}.`);
  const r = finite(fn, 'roughness', roughness);
  if (r <= 0 || r > 1) fail(fn, `roughness must be above 0 and at most 1, got ${r}.`);
  count(fn, 'grid', grid, 1, 8192);
  const alpha = r * r;
  const v: Vec3 = [Math.sqrt(1 - c * c), 0, c];
  let a = 0;
  let b = 0;
  for (let i = 0; i < grid; i++) {
    const t = (i + 0.5) / grid;
    const thetaH = Math.atan(alpha * Math.sqrt(t / (1 - t)));
    for (let j = 0; j < grid; j++) {
      const phi = (2 * Math.PI * (j + 0.5)) / grid;
      const h: Vec3 = [Math.sin(thetaH) * Math.cos(phi), Math.sin(thetaH) * Math.sin(phi), Math.cos(thetaH)];
      const vh = v[0] * h[0] + v[2] * h[2];
      const l: Vec3 = [2 * vh * h[0] - v[0], 2 * vh * h[1], 2 * vh * h[2] - v[2]];
      if (l[2] <= 0 || vh <= 0) continue;
      const d = ggxDistributionCpu([0, 0, 1], h, alpha);
      const pdf = (d * h[2]) / (4 * vh);
      const brdf = d * ggxVisibilityCpu(c, l[2], alpha);
      const fc = (1 - vh) ** 5;
      const w = (brdf * l[2]) / pdf;
      a += (1 - fc) * w;
      b += fc * w;
    }
  }
  return [a / (grid * grid), b / (grid * grid)];
}

/** prefiltered * (f0 A + B). */
export function splitSumSpecularCpu(prefiltered: Vec3, dfg: Vec2, f0: Vec3): Vec3 {
  return [0, 1, 2].map((k) => prefiltered[k]! * (f0[k]! * dfg[0] + dfg[1])) as Vec3;
}

/** The prefiltered mip level of a perceptual roughness: saturate(roughness) (levels - 1). */
export function splitSumLevelCpu(roughness: number, levels: number): number {
  count('splitSumLevelCpu', 'levels', levels, 1, 32);
  return Math.min(Math.max(finite('splitSumLevelCpu', 'roughness', roughness), 0), 1) * (levels - 1);
}

/** The source mip of one prefilter sample: max(0.5 log2((1 / (n pdf)) / (4 pi / texels)) + 1, 0). */
export function splitSumSampleLevelCpu(pdf: number, sampleCount: number, texels: number): number {
  const solid = 1 / (sampleCount * Math.max(pdf, 1e-8));
  return Math.max(0.5 * Math.log2(solid / ((4 * Math.PI) / texels)) + 1, 0);
}

/**
 * The prefiltered radiance around `reflection` for a radiance function, by the shader's estimator
 * without the mip lookup: sum L(l_i) nl_i / sum nl_i, N = V = R. For smooth environments only.
 */
export function splitSumPrefilterCpu(radiance: (direction: Vec3) => Vec3, reflection: Vec3, roughness: number, sampleCount: number): Vec3 {
  const alpha = roughness * roughness;
  if (alpha < 1e-4) return radiance(reflection);
  const n = reflection;
  const up: Vec3 = Math.abs(n[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0];
  const tRaw: Vec3 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const tl = Math.hypot(...tRaw);
  const t: Vec3 = [tRaw[0] / tl, tRaw[1] / tl, tRaw[2] / tl];
  const b: Vec3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const sum: Vec3 = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < sampleCount; i++) {
    const h = ggxSampleVisibleNormalCpu([0, 0, 1], [alpha, alpha], splitSumHammersleyCpu(i, sampleCount));
    const l: Vec3 = [2 * h[2] * h[0], 2 * h[2] * h[1], 2 * h[2] * h[2] - 1];
    if (l[2] <= 0) continue;
    const world: Vec3 = [0, 1, 2].map((k) => t[k]! * l[0] + b[k]! * l[1] + n[k]! * l[2]) as Vec3;
    const value = radiance(world);
    for (let k = 0; k < 3; k++) sum[k] += value[k]! * l[2];
    weight += l[2];
  }
  return [sum[0] / weight, sum[1] / weight, sum[2] / weight];
}

export interface SplitSumIblOptions {
  /** Width of the prefiltered level 0 and of the source, a power of two from 16 to 2048; the height is half. Default 256. */
  readonly size?: number;
  /** Prefiltered levels, roughness k / (levels - 1); from 2 to log2(size / 2) + 1. Default 6. */
  readonly levels?: number;
  /** Visible-normal samples per prefiltered texel, 1 to 4096. Default 128. */
  readonly samples?: number;
  /** Width and height of the DFG table, 4 to 512. Default 64. */
  readonly dfgSize?: number;
  /** Samples per DFG texel, 1 to 16384. Default 1024. */
  readonly dfgSamples?: number;
  /** Label prefix of the GPU objects. Default `'split-sum-ibl'`. */
  readonly label?: string;
}

export interface SplitSumIbl {
  /** dfgSize x dfgSize rgba16float, (A, B) in rg at uv (nv, roughness). Valid after the frame of the first `encode`. */
  readonly dfg: Texture;
  /** size x size/2 rgba16float, `levels` mips, equirectangular as in sh-irradiance. Valid after each `encode`'s frame. */
  readonly prefiltered: Texture;
  /** The prefiltered level count (`splitSumLevel(roughness, levels)` gives the level). */
  readonly levels: number;
  /** For `prefiltered`: linear filtering, repeat in u (the map wraps around), clamp in v, linear between mips. */
  readonly sampler: GPUSampler;
  /** For `dfg`: linear filtering, clamp to edge in both directions (a repeating sampler blends nv = 1 with nv = 0). */
  readonly dfgSampler: GPUSampler;
  /** Adds the passes that prefilter `environment` (equirectangular, mip 0, any size) to `frame`; the DFG table too the first time. */
  encode(frame: Frame, environment: Target | Texture): void;
  /** Releases the textures and the passes. Calling it again does nothing. */
  dispose(): void;
}

export async function createSplitSumIbl(gpu: Gpu, options: SplitSumIblOptions = {}): Promise<SplitSumIbl> {
  const fn = 'createSplitSumIbl';
  if (!options || typeof options !== 'object') fail(fn, `options must be an object, got ${String(options)}.`);
  const size = options.size ?? 256;
  if (!Number.isInteger(size) || size < 16 || size > 2048 || (size & (size - 1)) !== 0) {
    fail(fn, `size must be a power of two from 16 to 2048, got ${String(size)}.`);
  }
  const sourceLevels = Math.log2(size / 2) + 1;
  const levels = count(fn, 'levels', options.levels ?? 6, 2, sourceLevels);
  const samples = count(fn, 'samples', options.samples ?? 128, 1, 4096);
  const dfgSize = count(fn, 'dfgSize', options.dfgSize ?? 64, 4, 512);
  const dfgSamples = count(fn, 'dfgSamples', options.dfgSamples ?? 1024, 1, 16384);
  if (options.label !== undefined && typeof options.label !== 'string') fail(fn, `label must be a string, got ${String(options.label)}.`);
  const label = options.label ?? 'split-sum-ibl';

  const textures: Texture[] = [];
  const kernels: Compute[] = [];
  const releaseAll = () => {
    for (const kernel of kernels) kernel.dispose();
    for (const t of textures) t.destroy();
  };
  const own = <T>(list: T[], item: T): T => {
    list.push(item);
    return item;
  };
  const linear = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
  });
  // copy_src so the tables can be read back (tests, or a caller saving them).
  const clamped = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const usage = ['texture_binding', 'storage_binding', 'copy_src'] as const;
  let dfg: Texture;
  let base: Texture;
  let source: Texture;
  let prefiltered: Texture;
  let dfgPass: Compute;
  let sourcePass: Compute;
  const downsamplePasses: Compute[] = [];
  const prefilterPasses: Compute[] = [];
  try {
    dfg = own(textures, texture(gpu, { kind: '2d', size: [dfgSize, dfgSize], format: 'rgba16float', usage: [...usage], label: `${label}-dfg` }));
    base = own(textures, texture(gpu, { kind: '2d', size: [size, size / 2], format: 'rgba16float', usage: [...usage], label: `${label}-base` }));
    source = own(
      textures,
      texture(gpu, { kind: '2d', size: [size, size / 2], format: 'rgba16float', mipLevelCount: sourceLevels, usage: [...usage], label: `${label}-source` }),
    );
    prefiltered = own(
      textures,
      texture(gpu, { kind: '2d', size: [size, size / 2], format: 'rgba16float', mipLevelCount: levels, usage: [...usage], label: `${label}-prefiltered` }),
    );
    const mip = (t: Texture, level: number) => t.createView({ baseMipLevel: level, mipLevelCount: 1 });
    dfgPass = own(kernels, compute(gpu, dfgShader, { label: `${label}-dfg`, set: { table: { sampleCount: dfgSamples, _pad0: 0, _pad1: 0, _pad2: 0 }, dfg } }));
    // Storage views select one mip; sampled bindings always take whole textures (compatibility mode).
    sourcePass = own(kernels, compute(gpu, sourceShader, { label: `${label}-source`, set: { linearSampler: linear, destination: base } }));
    for (let k = 0; k < sourceLevels; k++) {
      downsamplePasses.push(
        own(
          kernels,
          compute(gpu, downsampleShader, {
            label: `${label}-downsample-${k}`,
            set: { downsample: { scale: 2 ** k, _pad0: 0, _pad1: 0, _pad2: 0 }, base, destination: mip(source, k) },
          }),
        ),
      );
    }
    for (let k = 0; k < levels; k++) {
      prefilterPasses.push(
        own(
          kernels,
          compute(gpu, prefilterShader, {
            label: `${label}-prefilter-${k}`,
            set: {
              prefilter: { roughness: k / (levels - 1), sampleCount: samples, sourceTexels: size * (size / 2), _pad: 0 },
              source,
              linearSampler: linear,
              destination: mip(prefiltered, k),
            },
          }),
        ),
      );
    }
    await Promise.all(kernels.map((kernel) => kernel.compile()));
  } catch (error) {
    try {
      releaseAll();
    } catch {
      // Cleanup must not replace the construction error.
    }
    throw error;
  }

  let disposed = false;
  let dfgBaked = false;
  let bound: Target | Texture | undefined;
  const groups = (width: number, height: number): [number, number] => [Math.ceil(width / 8), Math.ceil(height / 8)];
  return {
    dfg: dfg!,
    prefiltered: prefiltered!,
    levels,
    sampler: linear,
    dfgSampler: clamped,
    encode(frame, environment) {
      if (disposed) throw new Error('splitSumIbl.encode: called after dispose().');
      if (!environment || typeof environment !== 'object') {
        throw new TypeError(`splitSumIbl.encode: environment must be a Target or a Texture, got ${String(environment)}.`);
      }
      if (environment !== bound) {
        sourcePass!.set({ environment });
        bound = environment;
      }
      const bakeDfg = !dfgBaked;
      frame.computePass({ label }, (pass) => {
        if (bakeDfg) pass.dispatch(dfgPass!, ...groups(dfgSize, dfgSize));
        pass.dispatch(sourcePass!, ...groups(size, size / 2));
        downsamplePasses.forEach((kernel, k) => pass.dispatch(kernel, ...groups(Math.max(1, size >> k), Math.max(1, size >> (k + 1)))));
        prefilterPasses.forEach((kernel, k) => pass.dispatch(kernel, ...groups(Math.max(1, size >> k), Math.max(1, size >> (k + 1)))));
      });
      dfgBaked = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
    },
  };
}
