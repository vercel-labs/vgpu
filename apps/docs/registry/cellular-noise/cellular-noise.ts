import { pcgHash2dCpu, pcgHash3dCpu } from '../pcg-hash/pcg-hash';

type Point2 = readonly [number, number];
type Point3 = readonly [number, number, number];
export interface CellularNoise { readonly f1: number; readonly f2: number; readonly id: number }

// Brute force a larger window than the shader and rank all Euclidean distances.
function sample(n: number, p: readonly number[], period?: readonly number[]): CellularNoise {
  if (!Array.isArray(p) || p.length !== n || !Array.from(p).every(x => Math.abs(x) <= 2 ** 20 && Number.isFinite(x))) {
    throw new RangeError(`p must contain ${n} finite coordinates within ±2^20`);
  }
  if (period !== undefined && (!Array.isArray(period) || period.length !== n ||
    !Array.from(period).every(x => Number.isInteger(x) && x >= 1 && x <= 2 ** 20))) {
    throw new RangeError(`period must contain ${n} integers in [1, 2^20]`);
  }
  const points = [];
  for (let i = 0; i < 7 ** n; i++) {
    const cell = p.map((x, k) => Math.floor(x) + Math.floor(i / 7 ** k) % 7 - 3);
    const key = cell.map((x, k) => period ? ((x % period[k]!) + period[k]!) % period[k]! : x >>> 0);
    const hash = n === 2 ? pcgHash2dCpu([key[0]!, key[1]!]) : pcgHash3dCpu([key[0]!, key[1]!, key[2]!]);
    const distance = Math.hypot(...cell.map((x, k) => x + (hash[k]! >>> 16) / 65536 - p[k]!));
    points.push({ distance, id: hash[0] });
  }
  points.sort((a, b) => a.distance - b.distance);
  return { f1: points[0]!.distance, f2: points[1]!.distance, id: points[0]!.id };
}

export const cellularNoise2Cpu = (p: Point2) => sample(2, p);
export const cellularNoise3Cpu = (p: Point3) => sample(3, p);
export const cellularNoise2TiledCpu = (p: Point2, period: Point2) => sample(2, p, period);
export const cellularNoise3TiledCpu = (p: Point3, period: Point3) => sample(3, p, period);
