type Pair = readonly [number, number];
type Triple = readonly [number, number, number];
function check(v: readonly number[], length: number, field: string) {
  if (v?.length !== length || !v.every(Number.isFinite)) throw new RangeError(field);
}
/** Reference: cross the decision boundaries between adjacent levels. */
export function steppedGradientCpu(value: number, levels = 6) {
  if (!Number.isFinite(value)) throw new RangeError('value');
  if (!Number.isInteger(levels) || levels < 2 || levels > 256) throw new RangeError('levels');
  const n = levels - 1;
  for (let i = 0; i < n; i++) if (value < (2 * i + 1) / (2 * n)) return i / n;
  return 1;
}
export function steppedGradientRampCpu(low: Triple, high: Triple, value: number, levels = 6): Triple {
  check(low, 3, 'low');
  check(high, 3, 'high');
  const t = steppedGradientCpu(value, levels);
  const channel = (i: number) => low[i]! * (1 - t) + high[i]! * t;
  return [channel(0), channel(1), channel(2)];
}
export function steppedGradientBoxCpu(offset: Pair, halfSize: Pair, falloff = 1, levels = 6) {
  check(offset, 2, 'offset');
  check(halfSize, 2, 'halfSize');
  if (halfSize.some((n) => n < 0)) throw new RangeError('halfSize');
  if (!Number.isFinite(falloff) || falloff < 0) throw new RangeError('falloff');
  const coverage = (i: number) => {
    const d = Math.abs(offset[i]!) - halfSize[i]!;
    return d <= 0 ? 1 : d >= falloff ? 0 : 1 - d / falloff;
  };
  return steppedGradientCpu(Math.min(coverage(0), coverage(1)), levels);
}
