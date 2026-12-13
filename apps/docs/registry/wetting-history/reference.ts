type Pair = readonly [number, number];

function check(field: string, value: number, low: number, high: number) {
  if (!Number.isFinite(value) || value < low || value > high) throw new RangeError(`${field} outside [${low}, ${high}]`);
}

export function wettingHistoryStep(previous: Pair, height: number, rates: Pair, deltaSeconds: number): Pair {
  check('height', height, -10000, 10000);
  check('deltaSeconds', deltaSeconds, 0, 60);
  check('filmRate', rates[0], 0, 1000);
  check('stainRate', rates[1], 0, rates[0]);
  const remaining = (i: 0 | 1) => {
    check('previous', previous[i], -10000, 10000);
    const excess = previous[i] - height;
    return height + Math.max(0, excess - rates[i] * deltaSeconds);
  };
  return [remaining(0), remaining(1)];
}

export function wettingHistoryCoverage(marks: Pair, elevation: number, width: number): Pair {
  check('width', width, Number.MIN_VALUE, Number.MAX_VALUE);
  check('elevation', elevation, -10000, 10000);
  function coverage(mark: number) {
    check('marks', mark, -10000, 10000);
    const t = Math.max(-1, Math.min(1, (mark - elevation) / width));
    return 0.5 + 0.25 * t * (3 - t * t);
  }
  return [coverage(marks[0]), coverage(marks[1])];
}
