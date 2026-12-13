// Independent scalar evaluation of the GDC 2011 local thickness model.
export function reference(
  n: readonly number[],
  l: readonly number[],
  v: readonly number[],
  mask: number,
  d: number,
  p: number,
  s: number,
  a: number,
) {
  const facing = -v.reduce((sum, x, i) => sum + x * l[i]!, 0);
  const bend = -v.reduce((sum, x, i) => sum + x * n[i]!, 0);
  const alignment = Math.min(1, Math.max(0, facing + d * bend));
  return mask * a + mask * s * Math.pow(alignment, p);
}
