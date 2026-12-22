import { virtualPipeInitial } from '../../virtual-pipe-erosion/erosion';

export const LAND_CELLS = 512;
const METRES = 6144 / LAND_CELLS;

/** A bare cone with a breached crater, before any water runs down it. Heights in cells, as the erosion wants. */
export function coneField() {
  const n = LAND_CELLS;
  const bed = Float32Array.from({ length: n * n }, (_, i) => {
    const x = ((i % n) + 0.5 - n / 2) * METRES, z = (Math.floor(i / n) + 0.5 - n / 2) * METRES;
    const u = x + 60 * Math.sin(z / 310 + 1) + 22 * Math.sin(z / 97 - x / 210), v = z + 66 * Math.cos(x / 280) + 20 * Math.sin(x / 88 + z / 190);
    const r = Math.hypot(u, v), bearing = Math.atan2(v, u);
    // Steep near the top, easing outwards, as loose rock settles.
    let h = 1420 * Math.exp(-((r / 1150) ** 0.94)) + 90;
    h += 210 * Math.exp(-(((u + 1250) ** 2 + (v - 500) ** 2) / 420 ** 2)) + 260 * Math.exp(-(((u - 1500) ** 2 + (v + 700) ** 2) / 560 ** 2));
    let relief = 0, a = x / 330, b = z / 330;
    for (let j = 0; j < 6; j++) {
      relief += (0.42 - Math.abs(Math.sin(a + Math.sin(b)) * Math.cos(b))) * 0.52 ** j;
      [a, b] = [1.57 * a + 1.25 * b + 0.6, 1.57 * b - 1.25 * a - 0.4];
    }
    const flank = Math.min(1, Math.max(0, (r - 130) / 700));
    h += (30 + 120 * flank) * relief + 34 * flank * Math.sin(bearing * 17 + 2.6 * relief + r / 420);
    // The crater: a bowl whose lip dips on the near right side.
    const rim = 1285 + 26 * Math.sin(bearing * 3 + 0.6) + 16 * Math.sin(bearing * 7 + 2) - 52 * Math.exp(-(((bearing - 0.9) / 0.5) ** 2)) + 22 * relief;
    const bowl = 1120 + (165 * r * r) / 118 ** 2;
    if (r < 330) h = Math.min(Math.max(h, 0), rim - Math.max(0, r - 118) * 0.62);
    if (r < 135) h = Math.min(h, bowl);
    return h / METRES;
  });
  return virtualPipeInitial(n, { bed });
}
