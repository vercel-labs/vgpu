import { stochasticDensityKeepCpu } from '../stochastic-density-lod';

export const columns = 192;
export const count = columns * 96;
export const near = 6;
export const far = 30;

// Keep the original ids in back-to-front order. The shader uses the same axial
// distance for the fractional weights; no GPU readback for the draw count.
export function compact(ids: Float32Array, retreat: number, enabled: boolean) {
  let n = 0;
  for (let id = count - 1; id >= 0; id--) {
    const d = 4 + Math.floor(id / columns) / 4 + retreat;
    if (!enabled || stochasticDensityKeepCpu(id, d, near, far) > 0) ids[n++] = id;
  }
  return n;
}
