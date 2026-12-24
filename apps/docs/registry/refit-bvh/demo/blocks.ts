/** A wavy disc of tumbling blocks: where each one is at a time, in seconds, and the box around it. */
export const BLOCKS = 5000;
const { cos, sin, sqrt } = Math;
const fraction = (i: number, k: number) => { const x = i * k; return x - Math.floor(x); };

/** Fills `blocks` with centre, shade, half extents, unused and rotation, and `boxes` with refit-bvh's eight numbers. */
export function moveBlocks(time: number, blocks: Float32Array, boxes: Float32Array): void {
  for (let i = 0; i < BLOCKS; i++) {
    const u = fraction(i + 0.5, 0.7548776662466927), v = fraction(i + 0.5, 0.5698402909980532), w = fraction(i + 0.5, 0.6180339887498949);
    const r = 1.55 + 3.5 * u ** 0.8, a = 2 * Math.PI * v + (time * 0.9) / r ** 1.2;
    const x = r * cos(a), z = r * sin(a), y = 1.5 + 0.42 * sin(2 * a + 1.5 * r - 0.8 * time) + (w - 0.5) * 0.7 * (0.35 + 0.25 * r);
    const long = 0.035 + 0.085 * fraction(i, 0.819) ** 2, half = [long, 0.03 + 0.02 * w, 0.03 + 0.02 * u];
    // Turn about an axis of its own.
    const p = 6.283 * w, c = 2 * v - 1, s = sqrt(1 - c * c), turn = 0.5 * (6.283 * u + time * (0.4 + w)), q = [s * cos(p) * sin(turn), c * sin(turn), s * sin(p) * sin(turn), cos(turn)] as const;
    blocks.set([x, y, z, u, ...half, 0, ...q], 12 * i);
    const [qx, qy, qz, qw] = q, [hx, hy, hz] = half as [number, number, number];
    const ex = Math.abs(1 - 2 * (qy * qy + qz * qz)) * hx + Math.abs(2 * (qx * qy - qw * qz)) * hy + Math.abs(2 * (qx * qz + qw * qy)) * hz;
    const ey = Math.abs(2 * (qx * qy + qw * qz)) * hx + Math.abs(1 - 2 * (qx * qx + qz * qz)) * hy + Math.abs(2 * (qy * qz - qw * qx)) * hz;
    const ez = Math.abs(2 * (qx * qz - qw * qy)) * hx + Math.abs(2 * (qy * qz + qw * qx)) * hy + Math.abs(1 - 2 * (qx * qx + qy * qy)) * hz;
    boxes.set([x - ex, y - ey, z - ez, 0, x + ex, y + ey, z + ez, 0], 8 * i);
  }
}
