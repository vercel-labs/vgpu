/**
 * The reference of `curl-noise`, test support only, written from Bridson, Hourihan, Nordenstam,
 * "Curl-Noise for Procedural Fluid Flow" (SIGGRAPH 2007) and the contract, in doubles: the velocity is
 * the curl of a vector potential psi = (N1, N2, N3), three uncorrelated noises (the paper: "the same
 * noise function evaluated at large offsets"; here the same noise with seeds seed, seed + 1, seed + 2),
 * each sampled at p + time * drift_i. The curl is taken by central differences of the Perlin reference
 * (not from the analytic gradient the shader uses).
 */
import { perlinNoise3Reference } from '../improved-perlin-noise/reference';

/** The drift of each potential component per unit of time (the contract's constants). */
export const DRIFT: readonly (readonly [number, number, number])[] = [
  [0.31, 0.17, 0.47],
  [-0.23, 0.41, 0.13],
  [0.19, -0.37, 0.29],
];

const u32 = (n: number) => n >>> 0;

export function potentialReference(p: readonly [number, number, number], time: number, seed: number, i: number): number {
  const d = DRIFT[i]!;
  return perlinNoise3Reference(p[0] + time * d[0], p[1] + time * d[1], p[2] + time * d[2], u32(seed + i));
}

export function curlNoise3Reference(p: readonly [number, number, number], time = 0, seed = 0, h = 1e-6): [number, number, number] {
  // partial(i, a) = d psi_i / d p_a.
  const partial = (i: number, a: number) => {
    const plus = [...p] as [number, number, number];
    const minus = [...p] as [number, number, number];
    plus[a] += h;
    minus[a] -= h;
    return (potentialReference(plus, time, seed, i) - potentialReference(minus, time, seed, i)) / (2 * h);
  };
  return [partial(2, 1) - partial(1, 2), partial(0, 2) - partial(2, 0), partial(1, 0) - partial(0, 1)];
}
