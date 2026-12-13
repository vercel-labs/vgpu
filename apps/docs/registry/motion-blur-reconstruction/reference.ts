type Size = readonly [number, number];
export function motionBlurCheckSize(size: Size) {
  if (size?.length !== 2 || size.some((n) => !Number.isInteger(n) || n < 1 || n > 4096))
    throw new RangeError('size');
}
const clamp = (x: number, hi = 1) => Math.min(hi, Math.max(0, x));
function cylinder(distance: number, r: number) {
  const t = clamp((distance / r - 0.95) * 10);
  return 1 - t * t * (3 - 2 * t);
}

/** A single search over all pixels in the neighbouring tiles, not two reductions. */
export function motionBlurReconstructionCpu(
  size: Size,
  color: ArrayLike<number>,
  velocity: ArrayLike<number>,
  depth: ArrayLike<number>
) {
  motionBlurCheckSize(size);
  const [w, h] = size;
  if (color.length !== w * h * 4) throw new RangeError('color');
  if (velocity.length !== w * h * 2) throw new RangeError('velocity');
  if (depth.length !== w * h) throw new RangeError('depth');
  const out = Float64Array.from(color);
  const speed = (i: number) => Math.hypot(velocity[2 * i]!, velocity[2 * i + 1]!);
  const radius = (i: number) => Math.max(0.5, Math.min(16, speed(i)));
  for (let ty = 0; ty < h; ty += 16)
    for (let tx = 0; tx < w; tx += 16) {
      let longest = 0.5,
        id = -1;
      for (let row = ty - 16; row <= ty + 16; row += 16)
        for (let col = tx - 16; col <= tx + 16; col += 16) {
          for (let y = Math.max(row, 0); y < Math.min(row + 16, h); y++)
            for (let x = Math.max(col, 0); x < Math.min(col + 16, w); x++) {
              const i = y * w + x;
              if (radius(i) > longest) {
                longest = radius(i);
                id = i;
              }
            }
        }
      if (id < 0) continue;
      const vx = (velocity[2 * id]! * longest) / speed(id),
        vy = (velocity[2 * id + 1]! * longest) / speed(id);
      for (let y = ty; y < Math.min(ty + 16, h); y++)
        for (let x = tx; x < Math.min(tx + 16, w); x++) {
          const i = y * w + x,
            rx = radius(i);
          let weight = 1 / rx;
          const sum = Array.from({ length: 4 }, (_, k) => color[4 * i + k]! * weight);
          const shift = (((13 * x + 7 * y) % 16) + 0.5) / 16 - 0.5;
          for (let tap = -7; tap <= 7; tap++) {
            if (!tap) continue;
            const t = (tap + shift) / 8;
            const u = clamp(Math.round(x + t * vx), w - 1),
              v = clamp(Math.round(y + t * vy), h - 1);
            const j = v * w + u,
              ry = radius(j),
              d = Math.hypot(x - u, y - v);
            const dz = (depth[i]! - depth[j]!) / 0.05;
            const a =
              clamp(1 + dz) * clamp(1 - d / ry) +
              clamp(1 - dz) * clamp(1 - d / rx) +
              2 * cylinder(d, rx) * cylinder(d, ry);
            weight += a;
            for (let k = 0; k < 4; k++) sum[k] = sum[k]! + a * color[j * 4 + k]!;
          }
          for (let k = 0; k < 4; k++) out[4 * i + k] = sum[k]! / weight;
        }
    }
  return out;
}
