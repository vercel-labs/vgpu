/**
 * The reference of `improved-perlin-noise`, test support only, written from Perlin, "Improving Noise"
 * (SIGGRAPH 2002) and the contract, in doubles. It follows the paper's description literally: the eight
 * linear functions g · (p - corner) at the corners of the lattice cube, interpolated trilinearly by
 * s(t) = 6t^5 - 15t^4 + 10t^3, the gradients taken from the paper's twelve cube-edge directions padded
 * to sixteen. The lattice hash replaces the paper's permutation P[P[P[i] + j] + k] by the same nesting
 * of `pcgHash`, with the seed hashed before it is added (the item's choice; see meta.ts). The gradient is not computed analytically here: the
 * tests take central differences of this function.
 */
import { pcgReference } from '../pcg-hash/reference';

/** The paper's 12 directions from the cube's centre to its edges, then the 4 padding vectors it names. */
export const PAPER_GRADIENTS: readonly (readonly [number, number, number])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

const u32 = (n: number) => ((n % 4294967296) + 4294967296) % 4294967296;

/** hash(i, j, k) = pcg(pcg(pcg(i + pcg(seed)) + j) + k), integer lattice coordinates as two's-complement u32. */
export function latticeHashReference(i: number, j: number, k: number, seed: number): number {
  return pcgReference(u32(pcgReference(u32(pcgReference(u32(i + pcgReference(seed))) + j)) + k));
}

export function fadeReference(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function perlinNoise3Reference(x: number, y: number, z: number, seed = 0): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const corner = (di: number, dj: number, dk: number) => {
    const g = PAPER_GRADIENTS[latticeHashReference(i + di, j + dj, k + dk, seed) % 16]!;
    return g[0] * (x - i - di) + g[1] * (y - j - dj) + g[2] * (z - k - dk);
  };
  const lerp = (a: number, b: number, t: number) => a + t * (b - a);
  const u = fadeReference(x - i);
  const v = fadeReference(y - j);
  const w = fadeReference(z - k);
  return lerp(
    lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v),
    lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v),
    w,
  );
}

/** The contract defines the 2D noise as the 3D noise on the plane z = 0. */
export function perlinNoise2Reference(x: number, y: number, seed = 0): number {
  return perlinNoise3Reference(x, y, 0, seed);
}

/** Central differences of the reference, step h: the gradient the analytic one must match. */
export function perlinNoise3GradientReference(x: number, y: number, z: number, seed = 0, h = 1e-6): [number, number, number] {
  const f = (a: number, b: number, c: number) => perlinNoise3Reference(a, b, c, seed);
  return [
    (f(x + h, y, z) - f(x - h, y, z)) / (2 * h),
    (f(x, y + h, z) - f(x, y - h, z)) / (2 * h),
    (f(x, y, z + h) - f(x, y, z - h)) / (2 * h),
  ];
}

/** The contract's fractal sum: octave o at frequency lacunarity^o, weight gain^o, seed + o; divided by the weights. */
export function perlinFbm3Reference(x: number, y: number, z: number, octaves: number, lacunarity: number, gain: number, seed = 0): number {
  let sum = 0;
  let weights = 0;
  for (let o = 0; o < octaves; o += 1) {
    const f = lacunarity ** o;
    const a = gain ** o;
    sum += a * perlinNoise3Reference(x * f, y * f, z * f, u32(seed + o));
    weights += a;
  }
  return weights > 0 ? sum / weights : 0;
}
