import { cellularNoise3TiledCpu } from '../cellular-noise/cellular-noise';
import { PERLIN_GRADIENTS, perlinLatticeHashCpu } from '../improved-perlin-noise/improved-perlin-noise';

type V = readonly [number, number, number];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function unit(x: number, name: string) {
  if (!Number.isFinite(x) || x < 0 || x > 1) throw new RangeError(`${name} must be in [0,1]`);
  return x;
}
function bands(w: V) {
  if (!Array.isArray(w) || w.length !== 3) throw new RangeError('w needs three bands');
  return (4 * unit(w[0], 'w') + 2 * unit(w[1], 'w') + unit(w[2], 'w')) / 7;
}
export function perlinWorleyDilateCpu(p: number, w: V) {
  return 1 - (1 - unit(p, 'p')) * (1 - bands(w));
}
export function perlinWorleyErodeCpu(d: number, w: V) {
  return clamp(1 - (1 - unit(d, 'd')) / (1 - bands(w) / 2));
}
function wrap(p: V): V {
  if (!Array.isArray(p) || p.length !== 3 || !Array.from(p).every(v => Number.isFinite(v) && Math.abs(v) <= 8192)) {
    throw new RangeError('p needs three finite coordinates within ±8192');
  }
  return [p[0]-Math.floor(p[0]), p[1]-Math.floor(p[1]), p[2]-Math.floor(p[2])];
}
function frequency(k: number) {
  if (!Number.isInteger(k) || k<1 || k>1024) throw new RangeError('period must be an integer in [1,1024]');
}
export function perlinWorleyBandCpu(point: V, k: number) {
  frequency(k);
  const p = wrap(point);
  return clamp(1 - cellularNoise3TiledCpu([p[0]*k,p[1]*k,p[2]*k], [k,k,k]).f1);
}
export function perlinWorleyDetailCpu(point: V): V {
  const p = wrap(point);
  return [perlinWorleyBandCpu(p,4), perlinWorleyBandCpu(p,8), perlinWorleyBandCpu(p,16)];
}
export function perlinWorleyGradientCpu(point: V, period: number) {
  frequency(period);
  const p = wrap(point);
  // Sum the tensor product basis, with periodic gradient keys but unwrapped offsets.
  let value = 0;
  for (let i = 0; i < 8; i++) {
    const c = p.map((x,j) => Math.floor(x*period) + ((i >> j) & 1));
    const key = perlinLatticeHashCpu([c[0]!%period,c[1]!%period,c[2]!%period]);
    const g = PERLIN_GRADIENTS[key & 15]!;
    let weight = 1, dot = 0;
    for (let j = 0; j < 3; j++) {
      const delta = p[j]! * period - c[j]!;
      const t = 1 - Math.abs(delta);
      weight *= 6*t**5 - 15*t**4 + 10*t**3;
      dot += g[j]! * delta;
    }
    value += weight * dot;
  }
  return clamp(0.5 + value/2);
}
export function perlinWorley3Cpu(p: V): readonly [number, number, number, number] {
  const w: V = [perlinWorleyBandCpu(p,8), perlinWorleyBandCpu(p,16), perlinWorleyBandCpu(p,32)];
  return [perlinWorleyDilateCpu(perlinWorleyGradientCpu(p,4), w), ...w];
}
