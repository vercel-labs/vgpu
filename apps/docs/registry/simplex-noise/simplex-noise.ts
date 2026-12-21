/**
 * The CPU twins of `simplex-noise.wgsl`, in doubles, written as the shader is (same skew, corner
 * order, gradients, hash and amplitudes), so a CPU value matches the shader's to f32 rounding.
 *
 * Wrong input throws a `RangeError` that names the field, before anything is computed: a coordinate
 * that is not finite, a point of the wrong length, a seed that is not a u32.
 */
import { pcgHashCpu } from '../pcg-hash/pcg-hash';

export const SIMPLEX_RADIUS_SQUARED = 0.5;
export const SIMPLEX_AMPLITUDE = { 2: 99, 3: 76, 4: 62 } as const;

const GRADIENTS_2D: readonly (readonly [number, number])[] = Array.from({ length: 8 }, (_, k) => {
  const angle = ((2 * k + 1) * Math.PI) / 8;
  return [Math.cos(angle), Math.sin(angle)] as const;
});

const GRADIENTS_3D: readonly (readonly [number, number, number])[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

function fail(field: string, rule: string, value: unknown): never {
  throw new RangeError(`simplex-noise: ${field} must be ${rule}, got ${String(value)}`);
}

function check(p: readonly number[], length: number, seed: number): void {
  if (!Array.isArray(p) || p.length !== length) fail('p', `a list of ${length} numbers`, p);
  p.forEach((value, i) => {
    if (!Number.isFinite(value)) fail(`p[${i}]`, 'a finite number', value);
  });
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) fail('seed', 'an integer from 0 to 4294967295', seed);
}

/** `simplexHash2/3/4`: nested pcgHash over the two's-complement bits of the cell, the seed hashed first. */
export function simplexHashCpu(cell: readonly number[], seed = 0): number {
  let h = pcgHashCpu(((cell[0]! >>> 0) + pcgHashCpu(seed)) >>> 0);
  for (let a = 1; a < cell.length; a += 1) h = pcgHashCpu((h + (cell[a]! >>> 0)) >>> 0);
  return h;
}

function gradient(h: number, n: number): number[] {
  if (n === 2) return [...GRADIENTS_2D[h & 7]!];
  if (n === 3) return [...GRADIENTS_3D[h & 15]!];
  const k = h & 31;
  const zero = k >> 3;
  const g = [0, 0, 0, 0];
  let bit = 0;
  for (let axis = 0; axis < 4; axis += 1) {
    if (axis === zero) continue;
    g[axis] = (k >> bit) & 1 ? -1 : 1;
    bit += 1;
  }
  return g;
}

/** Noise and gradient (gradient in the first n entries, the noise last). */
function evaluate(p: readonly number[], seed: number): number[] {
  const n = p.length as 2 | 3 | 4;
  const F = (Math.sqrt(n + 1) - 1) / n;
  const G = (1 - 1 / Math.sqrt(n + 1)) / n;
  const sum = p.reduce((a, b) => a + b, 0);
  const cell = p.map((v) => Math.floor(v + sum * F));
  const cellSum = cell.reduce((a, b) => a + b, 0);
  const d0 = p.map((v, a) => v - cell[a]! + cellSum * G);
  // Rank of each axis (0 = largest offset), a tie going to the lower axis.
  const rank = d0.map((v, a) => d0.reduce((r, w, b) => r + (b < a ? (w >= v ? 1 : 0) : b > a ? (w > v ? 1 : 0) : 0), 0));
  const result = new Array<number>(n + 1).fill(0);
  for (let k = 0; k <= n; k += 1) {
    const step = rank.map((r) => (r < k ? 1 : 0));
    const d = d0.map((v, a) => v - step[a]! + k * G);
    const t = Math.max(SIMPLEX_RADIUS_SQUARED - d.reduce((a, b) => a + b * b, 0), 0);
    const g = gradient(simplexHashCpu(cell.map((c, a) => c + step[a]!), seed), n);
    const gd = g.reduce((acc, v, a) => acc + v * d[a]!, 0);
    for (let a = 0; a < n; a += 1) result[a]! += t ** 4 * g[a]! - 8 * t ** 3 * gd * d[a]!;
    result[n]! += t ** 4 * gd;
  }
  return result.map((v) => v * SIMPLEX_AMPLITUDE[n]);
}

export function simplexNoise2Cpu(p: readonly [number, number], seed = 0): number {
  check(p, 2, seed);
  return evaluate(p, seed)[2]!;
}

export function simplexNoise3Cpu(p: readonly [number, number, number], seed = 0): number {
  check(p, 3, seed);
  return evaluate(p, seed)[3]!;
}

export function simplexNoise4Cpu(p: readonly [number, number, number, number], seed = 0): number {
  check(p, 4, seed);
  return evaluate(p, seed)[4]!;
}

/** `simplexNoise3Gradient(p, seed)`: `[d/dx, d/dy, d/dz, value]`, like the shader's vec4f. */
export function simplexNoise3GradientCpu(p: readonly [number, number, number], seed = 0): [number, number, number, number] {
  check(p, 3, seed);
  return evaluate(p, seed) as [number, number, number, number];
}
