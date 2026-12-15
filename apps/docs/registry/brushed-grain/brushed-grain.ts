import { simplexNoise3GradientCpu } from '../simplex-noise/simplex-noise';

type Point = readonly [number, number, number];
type Direction = readonly [number, number];

function sample(
  q: Point,
  across: Direction,
  frequency: Point,
  seed: number
): [number, number, number, number] {
  if (frequency.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new RangeError('Grain frequencies must be finite and nonnegative');
  }
  const [slope, depth, , variation] = simplexNoise3GradientCpu(
    [q[0] * frequency[0], q[1] * frequency[1], q[2] * frequency[2]],
    seed
  );
  return [across[0] * slope, across[1] * slope, depth, variation];
}

/** Parallel strokes along the supplied XY direction. Near-zero selects +X. */
export function brushedGrainLinearCpu([x, y, z]: Point, along: Direction, frequency: Point, seed: number) {
  const length = Math.hypot(...along);
  if (!Number.isFinite(length)) throw new RangeError('Grain direction must be finite');
  const tx = length > 1e-8 ? along[0] / length : 1;
  const ty = length > 1e-8 ? along[1] / length : 0;
  return sample([y * tx - x * ty, z, x * tx + y * ty], [-ty, tx], frequency, seed);
}

/** Concentric strokes about local Z, with the radial slope fading at the axis. */
export function brushedGrainCircularCpu([x, y, z]: Point, frequency: Point, seed: number) {
  const radius = Math.hypot(x, y);
  const denom = Math.max(0.01, radius);
  return sample([radius, z, y], [x / denom, y / denom], frequency, seed);
}
