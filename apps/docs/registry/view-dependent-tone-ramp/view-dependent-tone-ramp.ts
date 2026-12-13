import { bandedDiffuseRampCpu } from '../banded-diffuse-ramp/banded-diffuse-ramp';

type Row = [number,number,number,number];
type Vec = [number,number,number];
export interface ToneRampMap { low: Row; high: Row }
function check(name: string, value: number, minimum = -Infinity) {
  if (!Number.isFinite(value) || value < minimum) throw new RangeError(name);
  return value;
}
function clamp(d: number) { return Math.min(1,Math.max(0,check('detail',d))); }
export function toneRampMap(low: Row, high: Row): ToneRampMap {
  for (const [name,row] of Object.entries({low,high})) {
    if (row.length !== 4 || !Array.from(row).every(v => v>=0 && v<=1)) throw new RangeError(name);
  }
  return {low:[...low], high:[...high]};
}
export function toneRampLookupCpu(x: number, d: number, map: ToneRampMap) {
  const t = clamp(d);
  return (1-t)*bandedDiffuseRampCpu(x,map.low) + t*bandedDiffuseRampCpu(x,map.high);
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
