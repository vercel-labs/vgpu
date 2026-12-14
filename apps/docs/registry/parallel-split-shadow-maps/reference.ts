/** Positive forward distance. The next map starts one tenth of this interval early. */
export function parallelSplitShadowSelectCpu(depth: number, near: number, ends: readonly number[]) {
  if (!Number.isFinite(depth)) throw new RangeError('depth');
  if (!Number.isFinite(near) || near <= 0) throw new RangeError('near');
  if (!ends.length || ends.length > 4 || ends.some((d, i) => !Number.isFinite(d) || d <= (ends[i - 1] ?? near)))
    throw new RangeError('ends');
  const found = ends.findIndex((d) => depth < d);
  const index = found < 0 ? ends.length - 1 : found;
  const next = Math.min(index + 1, ends.length - 1);
  const end = ends[index]!;
  const width = (end - (ends[index - 1] ?? near)) / 10;
  return { index, next, weight: index === next ? 0 : Math.max(0, 1 - (end - depth) / width) };
}
