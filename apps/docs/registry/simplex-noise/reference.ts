/**
 * The reference of `simplex-noise`, test support only: one simplex noise for any dimension n, in
 * doubles, written from Perlin's description in US6867776B2 ("Standard for perlin noise", expired
 * 2022-01-08) and the contract, not from the shader (which unrolls n = 2, 3, 4 separately).
 *
 *  1. Skew: the input is skewed by F = (sqrt(n + 1) - 1) / n, so the simplex lattice becomes the
 *     integer lattice; its cell is floor(x + F * sum(x)).
 *  2. The simplex holding the point: sort the coordinates of the offset from the cell's lower corner,
 *     largest first, and step one axis at a time in that order (n + 1 vertices).
 *  3. Each vertex adds (r^2 - |d|^2)^4 (g . d) when positive, d the unskewed offset from the vertex
 *     (unskew G = (1 - 1 / sqrt(n + 1)) / n), g its gradient; the sum is scaled by the amplitude A_n.
 *
 * The patent's kernel is 8 (0.6 - |d|^2)^4 and it says radius and amplitude must be tuned per n: the
 * contract takes r^2 = 0.5, at which a vertex's kernel is zero on every simplex that does not contain
 * it, so the noise is continuous, and an amplitude per n that keeps it inside [-1, 1].
 */
import { pcgReference } from '../pcg-hash/reference';

export const KERNEL_RADIUS_SQUARED = 0.5;

/**
 * A_n: just under 1 / (the largest |sum| measured over 400 000 points in [-100, 100]^n: 0.00999, 0.01300,
 * 0.01583), so the measured values stay inside [-1, 1].
 */
export const AMPLITUDE: Readonly<Record<2 | 3 | 4, number>> = { 2: 99, 3: 76, 4: 62 };

/** 2D: eight unit vectors at odd multiples of 22.5 degrees (none on an axis or a diagonal). */
export const GRADIENTS_2D: readonly (readonly number[])[] = Array.from({ length: 8 }, (_, k) => {
  const angle = ((2 * k + 1) * Math.PI) / 8;
  return [Math.cos(angle), Math.sin(angle)];
});

/** 3D: the twelve cube-edge directions of Perlin (2002), padded to sixteen as in that paper. */
export const GRADIENTS_3D: readonly (readonly number[])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

/** 4D: the 32 midpoints of the hypercube's edges: one component 0 (index / 8), the others +-1 (bits of index % 8, first non-zero axis in bit 0). */
export const GRADIENTS_4D: readonly (readonly number[])[] = Array.from({ length: 32 }, (_, index) => {
  const zero = Math.floor(index / 8);
  const g = [0, 0, 0, 0];
  let bit = 0;
  for (let axis = 0; axis < 4; axis += 1) {
    if (axis === zero) continue;
    g[axis] = (index >> bit) & 1 ? -1 : 1;
    bit += 1;
  }
  return g;
});

const u32 = (n: number) => ((n % 4294967296) + 4294967296) % 4294967296;

/** hash = pcg(... pcg(pcg(i0 + pcg(seed)) + i1) ... + i_{n-1}). */
export function latticeHashReference(cell: readonly number[], seed: number): number {
  let h = pcgReference(u32(cell[0]! + pcgReference(seed)));
  for (let a = 1; a < cell.length; a += 1) h = pcgReference(u32(h + cell[a]!));
  return h;
}

function gradientOf(cell: readonly number[], seed: number): readonly number[] {
  const h = latticeHashReference(cell, seed);
  if (cell.length === 2) return GRADIENTS_2D[h % 8]!;
  if (cell.length === 3) return GRADIENTS_3D[h % 16]!;
  return GRADIENTS_4D[h % 32]!;
}

export function simplexNoiseReference(x: readonly number[], seed = 0): number {
  const n = x.length as 2 | 3 | 4;
  const F = (Math.sqrt(n + 1) - 1) / n;
  const G = (1 - 1 / Math.sqrt(n + 1)) / n;
  const skew = x.reduce((a, b) => a + b, 0) * F;
  const cell = x.map((v) => Math.floor(v + skew));
  const unskew = cell.reduce((a, b) => a + b, 0) * G;
  const d0 = x.map((v, a) => v - (cell[a]! - unskew));
  // Axes by decreasing offset; ties go to the lower axis.
  const order = [...d0.keys()].sort((a, b) => d0[b]! - d0[a]! || a - b);
  let sum = 0;
  const vertex = new Array<number>(n).fill(0);
  for (let k = 0; k <= n; k += 1) {
    if (k > 0) vertex[order[k - 1]!]! += 1;
    const d = d0.map((v, a) => v - vertex[a]! + k * G);
    const t = KERNEL_RADIUS_SQUARED - d.reduce((a, b) => a + b * b, 0);
    if (t <= 0) continue;
    const g = gradientOf(cell.map((c, a) => c + vertex[a]!), seed);
    sum += t ** 4 * d.reduce((acc, v, a) => acc + v * g[a]!, 0);
  }
  return AMPLITUDE[n] * sum;
}

/** Central differences of the reference: the gradient the analytic one must match. */
export function simplexGradientReference(x: readonly number[], seed = 0, h = 1e-6): number[] {
  return x.map((_, a) => {
    const plus = [...x];
    const minus = [...x];
    plus[a]! += h;
    minus[a]! -= h;
    return (simplexNoiseReference(plus, seed) - simplexNoiseReference(minus, seed)) / (2 * h);
  });
}
