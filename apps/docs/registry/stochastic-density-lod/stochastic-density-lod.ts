import { pcgHashCpu, pcgHashToUnitCpu } from '../pcg-hash/pcg-hash';

/** Weight for a persistent u32 id, using the shader's f32 transition boundaries. */
export function stochasticDensityKeepCpu(id: number, distance: number, near: number, far: number): number {
  const hash = pcgHashToUnitCpu(pcgHashCpu(id));
  const f = Math.fround;
  const d = f(distance);
  const lo = f(near);
  const hi = f(far);
  if (d <= lo) return 1;
  if (d >= hi) return 0;
  const progress = f(f(d - lo) / f(hi - lo));
  const t = Math.min(1, Math.max(0, 8 * progress - f(7 * hash)));
  return 1 - t * t * (3 - 2 * t);
}
