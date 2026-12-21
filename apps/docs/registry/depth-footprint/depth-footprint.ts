/** Return [coverage, first moment] for four depths in textureGather order. */
export function depthFootprint(
  samples: readonly [number, number, number, number],
  phase: readonly [number, number],
  reference: number,
  feather = 0,
): [number, number] {
  if (![...samples, ...phase, reference, feather].every(Number.isFinite) ||
      phase.some(t => t < 0 || t > 1) || feather < 0) {
    throw new RangeError('Expected finite depths, phase in [0,1] and nonnegative feather');
  }
  const [x, y] = phase;
  function interpolate(values: number[]) {
    const top = values[3]! * (1-x) + values[2]! * x;
    const bottom = values[0]! * (1-x) + values[1]! * x;
    return top * (1-y) + bottom * y;
  }
  const mask = samples.map(depth => {
    if (depth >= reference) return 0;
    if (reference-depth >= feather) return 1;
    const t = (reference-depth) / feather;
    return t*t*(3-2*t);
  });
  return [interpolate(mask), interpolate(samples.map((d, i) => d * mask[i]!))];
}
