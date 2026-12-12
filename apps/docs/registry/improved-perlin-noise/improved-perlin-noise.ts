/**
 * The CPU twins of `improved-perlin-noise.wgsl`, in doubles: the same lattice hash (`pcgHashCpu`), the
 * same gradients and fade, so a CPU value matches the shader's to f32 rounding. Use them to place
 * things on the CPU where the shader's noise is (a camera above a noise terrain, spawn points).
 *
 * Wrong input throws a `RangeError` that names the field, before anything is computed: a coordinate
 * that is not finite, a seed that is not a u32, octaves that are not an integer from 0 to 32, a
 * lacunarity or gain that is not finite and positive.
 */
import { pcgHashCpu } from '../pcg-hash/pcg-hash';

type Vec3 = readonly [number, number, number];

export interface PerlinFbmOptions {
  /** Octaves summed; 0 gives 0. Default 5. */
  readonly octaves?: number;
  /** Frequency ratio between octaves. Default 2. */
  readonly lacunarity?: number;
  /** Weight ratio between octaves. Default 0.5. */
  readonly gain?: number;
  /** The seed of the first octave; octave o uses seed + o. Default 0. */
  readonly seed?: number;
}

export const PERLIN_FBM_DEFAULTS = { octaves: 5, lacunarity: 2, gain: 0.5, seed: 0 } as const;

/** The paper's twelve cube-edge directions, then its four padding vectors; the shader's table. */
export const PERLIN_GRADIENTS: readonly Vec3[] = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1],
];

function fail(field: string, rule: string, value: unknown): never {
  throw new RangeError(`improved-perlin-noise: ${field} must be ${rule}, got ${String(value)}`);
}

function checkPoint(point: readonly number[], length: number, field: string): void {
  if (!Array.isArray(point) || point.length !== length) fail(field, `a list of ${length} numbers`, point);
  point.forEach((value, i) => {
    if (!Number.isFinite(value)) fail(`${field}[${i}]`, 'a finite number', value);
  });
}

function checkSeed(seed: number, field = 'seed'): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) fail(field, 'an integer from 0 to 4294967295', seed);
}

/** Two's-complement bits of a lattice coordinate, as the shader's bitcast<u32>(i32). */
const bits = (n: number): number => n >>> 0;

/** `perlinLatticeHash(cell, seed)`. */
export function perlinLatticeHashCpu(cell: Vec3, seed = 0): number {
  return pcgHashCpu((pcgHashCpu((pcgHashCpu((bits(cell[0]) + pcgHashCpu(seed)) >>> 0) + bits(cell[1])) >>> 0) + bits(cell[2])) >>> 0);
}

function gradientAt(i: number, j: number, k: number, seed: number): Vec3 {
  return PERLIN_GRADIENTS[perlinLatticeHashCpu([i, j, k], seed) & 15]!;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const fadeDerivative = (t: number) => 30 * t * t * (t - 1) * (t - 1);

function evaluate(x: number, y: number, z: number, seed: number): [number, number, number, number] {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const f = [x - i, y - j, z - k] as const;
  const s = f.map(fade);
  const ds = f.map(fadeDerivative);
  const g: Vec3[] = [];
  const n: number[] = [];
  for (const [di, dj, dk] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) {
    const gradient = gradientAt(i + di!, j + dj!, k + dk!, seed);
    g.push(gradient);
    n.push(gradient[0] * (f[0] - di!) + gradient[1] * (f[1] - dj!) + gradient[2] * (f[2] - dk!));
  }
  const [n000, n100, n010, n110, n001, n101, n011, n111] = n as [number, number, number, number, number, number, number, number];
  const [u, v, w] = s as [number, number, number];
  const k1 = n100 - n000;
  const k2 = n010 - n000;
  const k3 = n001 - n000;
  const k4 = n000 - n100 - n010 + n110;
  const k5 = n000 - n010 - n001 + n011;
  const k6 = n000 - n100 - n001 + n101;
  const k7 = -n000 + n100 + n010 - n110 + n001 - n101 - n011 + n111;
  const value = n000 + k1 * u + k2 * v + k3 * w + k4 * u * v + k5 * v * w + k6 * w * u + k7 * u * v * w;
  const polynomial = [k1 + k4 * v + k6 * w + k7 * v * w, k2 + k5 * w + k4 * u + k7 * w * u, k3 + k6 * u + k5 * v + k7 * u * v];
  const gradient = [0, 1, 2].map((a) => {
    const [g000, g100, g010, g110, g001, g101, g011, g111] = g.map((c) => c[a]!) as [number, number, number, number, number, number, number, number];
    const blended = g000 + u * (g100 - g000) + v * (g010 - g000) + w * (g001 - g000)
      + u * v * (g000 - g100 - g010 + g110) + v * w * (g000 - g010 - g001 + g011) + w * u * (g000 - g100 - g001 + g101)
      + u * v * w * (-g000 + g100 + g010 - g110 + g001 - g101 - g011 + g111);
    return blended + ds[a]! * polynomial[a]!;
  });
  return [gradient[0]!, gradient[1]!, gradient[2]!, value];
}

/** `perlinNoise3(p, seed)`: in [-1.0364, 1.0364], 0 on lattice points. */
export function perlinNoise3Cpu(p: Vec3, seed = 0): number {
  checkPoint(p, 3, 'p');
  checkSeed(seed);
  return evaluate(p[0], p[1], p[2], seed)[3];
}

/** `perlinNoise2(p, seed)`: the 3D noise on the plane z = 0. */
export function perlinNoise2Cpu(p: readonly [number, number], seed = 0): number {
  checkPoint(p, 2, 'p');
  checkSeed(seed);
  return evaluate(p[0], p[1], 0, seed)[3];
}

/** `perlinNoise3Gradient(p, seed)`: `[d/dx, d/dy, d/dz, value]`, like the shader's vec4f. */
export function perlinNoise3GradientCpu(p: Vec3, seed = 0): [number, number, number, number] {
  checkPoint(p, 3, 'p');
  checkSeed(seed);
  return evaluate(p[0], p[1], p[2], seed);
}

/** `perlinFbm3(p, seed, octaves, lacunarity, gain)` with the defaults of `PERLIN_FBM_DEFAULTS`. */
export function perlinFbm3Cpu(p: Vec3, options: PerlinFbmOptions = {}): number {
  const { octaves, lacunarity, gain, seed } = { ...PERLIN_FBM_DEFAULTS, ...options };
  checkPoint(p, 3, 'p');
  checkSeed(seed, 'options.seed');
  if (!Number.isInteger(octaves) || octaves < 0 || octaves > 32) fail('options.octaves', 'an integer from 0 to 32', octaves);
  if (!Number.isFinite(lacunarity) || lacunarity <= 0) fail('options.lacunarity', 'a finite number above 0', lacunarity);
  if (!Number.isFinite(gain) || gain <= 0) fail('options.gain', 'a finite number above 0', gain);
  let sum = 0;
  let weights = 0;
  let frequency = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o += 1) {
    sum += weight * evaluate(p[0] * frequency, p[1] * frequency, p[2] * frequency, (seed + o) >>> 0)[3];
    weights += weight;
    frequency *= lacunarity;
    weight *= gain;
  }
  return weights > 0 ? sum / weights : 0;
}
