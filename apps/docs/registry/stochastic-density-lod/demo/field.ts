import { stochasticDensityKeepCpu } from '../stochastic-density-lod';

export const columns = 192;
export const count = columns * 96;
export const near = 4;
export const far = 21;
export const modes = ['Full', 'Cut', 'Fade'] as const;
export type Mode = (typeof modes)[number];

// Back-to-front for alpha blending. The midpoint of the cubic is exactly the
// hashed threshold, so Cut and Fade differ only in how they cross it.
export function compact(ids: Float32Array, camera: number, mode: Mode) {
  let n = 0;
  for (let id = count - 1; id >= 0; id--) {
    const d = Math.fround(2.5 + Math.floor(id / columns) * 0.4) - camera;
    if (d < 1) continue;
    if (mode === 'Full' || stochasticDensityKeepCpu(id, d, near, far) > (mode === 'Cut' ? 0.5 : 0)) ids[n++] = id;
  }
  return n;
}
