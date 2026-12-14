export interface BandedDiffuseBands {
  thresholds: [number, number, number];
  levels: [number, number, number, number];
}
function finite(field: string, x: number) {
  if (!Number.isFinite(x)) throw new RangeError(field);
  return x;
}
function unit(x: number) { return Math.min(1, Math.max(0, x)); }
function check(name: string, values: number[], size: number) {
  if (values.length !== size) throw new RangeError(name);
  for (const value of values) if (finite(name, value) !== unit(value)) throw new RangeError(name);
}
export function bandedDiffuseUniform(
  thresholds: BandedDiffuseBands['thresholds'] = [.25, .75, .9],
  levels: BandedDiffuseBands['levels'] = [.2, .6, 1, 1],
): BandedDiffuseBands {
  check('thresholds', thresholds, 3);
  check('levels', levels, 4);
  if (!(thresholds[0] < thresholds[1] && thresholds[1] < thresholds[2])) throw new RangeError('thresholds');
  return { thresholds: [...thresholds], levels: [...levels] };
}
export function bandedDiffuseOffsetCpu(x: number, offset: number) {
  return unit(finite('x', x) + finite('offset', offset));
}
export function bandedDiffuseSoftnessCpu(dx: number, dy: number) {
  return Math.hypot(finite('dx', dx), finite('dy', dy));
}
export function bandedDiffuseRampCpu(x: number, row: BandedDiffuseBands['levels']) {
  check('row', row, 4);
  return row[Math.min(3, Math.floor(4 * unit(finite('x', x))))]!;
}
// Integrate the lengths falling inside each constant interval independently.
export function bandedDiffuseCpu(x: number, bands: BandedDiffuseBands, w: number) {
  const { thresholds, levels } = bandedDiffuseUniform(bands.thresholds, bands.levels);
  const centre = unit(finite('x', x));
  if (finite('w', w) < 0) throw new RangeError('w');
  if (!w) return levels[thresholds.filter(t => centre >= t).length]!;
  const cuts = [0, ...thresholds.map(t => unit((t - centre) / w + .5)), 1];
  return levels.reduce((sum, value, i) => sum + value * (cuts[i + 1]! - cuts[i]!), 0);
}
