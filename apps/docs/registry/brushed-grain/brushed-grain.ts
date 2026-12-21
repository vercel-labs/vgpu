import { simplexNoise3GradientCpu } from '../simplex-noise/simplex-noise';

type Point = readonly [number, number, number];
type Direction = readonly [number, number];

/** A starting frequency for a panel width or dial diameter in local units. */
export function brushedGrainFrequencyCpu(width: number): Point {
  if (!Number.isFinite(width) || width <= 0) throw new RangeError('Grain width must be finite and positive');
  return [192 / width, 192 / width, 6 / width];
}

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
  const gain = frequency[0] / Math.max(1, radius * frequency[0]);
  return sample([radius, z, y], [x * gain, y * gain], frequency, seed);
}
