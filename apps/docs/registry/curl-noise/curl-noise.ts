/**
 * The CPU twin of `curl-noise.wgsl`, in doubles: the same potential (`perlinNoise3GradientCpu` with seeds
 * seed, seed + 1, seed + 2, drifting with time) and the same curl, so a CPU velocity matches the shader's
 * to f32 rounding. Use it to move a few things on the CPU in the same wind as GPU particles.
 *
 * Wrong input throws a `RangeError` that names the field: a coordinate or time that is not finite, a
 * seed that is not a u32.
 */
import { perlinNoise3GradientCpu } from '../improved-perlin-noise/improved-perlin-noise';

type Vec3 = readonly [number, number, number];

/** The drift of each potential component per unit of time; the shader's constants. */
export const CURL_NOISE_DRIFT: readonly Vec3[] = [
  [0.31, 0.17, 0.47],
  [-0.23, 0.41, 0.13],
  [0.19, -0.37, 0.29],
];

function fail(field: string, rule: string, value: unknown): never {
  throw new RangeError(`curl-noise: ${field} must be ${rule}, got ${String(value)}`);
}

/** `curlNoise3(position, time, seed)`. */
export function curlNoise3Cpu(position: Vec3, time = 0, seed = 0): [number, number, number] {
  if (!Array.isArray(position) || position.length !== 3) fail('position', 'a list of 3 numbers', position);
  position.forEach((value, i) => {
    if (!Number.isFinite(value)) fail(`position[${i}]`, 'a finite number', value);
  });
  if (!Number.isFinite(time)) fail('time', 'a finite number', time);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) fail('seed', 'an integer from 0 to 4294967295', seed);
  const g = CURL_NOISE_DRIFT.map((drift, i) =>
    perlinNoise3GradientCpu(
      [position[0] + time * drift[0], position[1] + time * drift[1], position[2] + time * drift[2]],
      (seed + i) >>> 0,
    ),
  );
  const [g0, g1, g2] = [g[0]!, g[1]!, g[2]!];
  return [g2[1]! - g1[2]!, g0[2]! - g2[0]!, g1[0]! - g0[1]!];
}
