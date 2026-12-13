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
function billows(p: V, k: number) {
  return clamp(1 - cellularNoise3TiledCpu([p[0]*k,p[1]*k,p[2]*k], [k,k,k]).f1);
}
export function perlinWorleyDetailCpu(point: V): V {
  const p = wrap(point);
  return [billows(p,4), billows(p,8), billows(p,16)];
}
export function perlinWorley3Cpu(point: V): readonly [number, number, number, number] {
  const p = wrap(point);
  // Sum the tensor product basis, with periodic gradient keys but unwrapped offsets.
  let value = 0;
  for (let i = 0; i < 8; i++) {
    const c = p.map((x,j) => Math.floor(x*4) + ((i >> j) & 1));
    const key = perlinLatticeHashCpu([c[0]!%4,c[1]!%4,c[2]!%4]);
    const g = PERLIN_GRADIENTS[key & 15]!;
    let weight = 1, dot = 0;
    for (let j = 0; j < 3; j++) {
      const delta = p[j]! * 4 - c[j]!;
      const t = 1 - Math.abs(delta);
      weight *= 6*t**5 - 15*t**4 + 10*t**3;
      dot += g[j]! * delta;
    }
    value += weight * dot;
  }
  const w: V = [billows(p,8), billows(p,16), billows(p,32)];
  return [perlinWorleyDilateCpu(clamp(0.5 + value/2), w), ...w];
}
