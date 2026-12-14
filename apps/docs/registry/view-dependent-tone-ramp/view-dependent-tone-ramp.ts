import { bandedDiffuseCpu, bandedDiffuseUniform, type BandedDiffuseBands } from '../banded-diffuse-ramp/banded-diffuse-ramp';

type Row = [number,number,number,number];
type Vec = [number,number,number];
export interface ToneRampMap { low: BandedDiffuseBands; high: BandedDiffuseBands }
function check(name: string, value: number, minimum = -Infinity) {
  if (!Number.isFinite(value) || value < minimum) throw new RangeError(name);
  return value;
}
function clamp(d: number) { return Math.min(1,Math.max(0,check('detail',d))); }
type Cuts = BandedDiffuseBands['thresholds'];
export function toneRampMap(low: Row, high: Row, lowCuts: Cuts = [.25,.5,.75], highCuts: Cuts = [.25,.5,.75]): ToneRampMap {
  return {low: bandedDiffuseUniform(lowCuts,low), high: bandedDiffuseUniform(highCuts,high)};
}
export function toneRampLookupCpu(x: number, d: number, map: ToneRampMap, width = 0) {
  const t = clamp(d);
  const mix = (a: number, b: number) => (1-t)*a + t*b;
  const thresholds = map.low.thresholds.map((v,i) => mix(v,map.high.thresholds[i]!)) as Cuts;
  const levels = map.low.levels.map((v,i) => mix(v,map.high.levels[i]!)) as Row;
  return bandedDiffuseCpu(x,{thresholds, levels},width);
}
export function toneRampDetailDepthCpu(z: number, nearZ: number, farZ: number) {
  if (check('z',z)<=0) throw new RangeError('z');
  if (check('nearZ',nearZ)<=0) throw new RangeError('nearZ');
  if (check('farZ',farZ)<=nearZ) throw new RangeError('farZ');
  return clamp(Math.log(farZ/z)/Math.log(farZ/nearZ));
}
export function toneRampDetailOrientationCpu(nDotV: number, r: number) {
  return Math.min(1,Math.abs(check('nDotV',nDotV))) ** check('r',r,0);
}
export function toneRampDetailHighlightCpu(rDotV: number, s: number) {
  return Math.min(1,Math.abs(check('rDotV',rDotV))) ** check('s',s,1);
}
export function toneRampAbstractNormalCpu(n: Vec, simple: Vec, d: number): Vec {
  for (const [field,v] of Object.entries({n,simple})) {
    if (!(Math.abs(Math.hypot(...v)-1)<.001)) throw new RangeError(field);
  }
  const a = clamp(d);
  const v = n.map((x,i) => a*x+(1-a)*simple[i]!);
  const length = Math.hypot(...v);
  return length < 1e-6 ? [...n] : v.map(x=>x/length) as Vec;
}
