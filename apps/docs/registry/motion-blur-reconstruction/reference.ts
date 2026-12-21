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
  depth: ArrayLike<number>,
  depthExtent = 0.05
) {
  motionBlurCheckSize(size);
  if (!Number.isFinite(depthExtent) || depthExtent <= 0) throw new RangeError('depthExtent');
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
          // Listing 1 defines a distribution over pixels. Collapse repeated
          // sample locations first, then integrate each of the three cases
          // separately, rather than stepping through the shader accumulator.
          const counts = new Map<number, number>();
          const jitter = (((13 * x + 7 * y) % 16) + 0.5) / 16 - 0.5;
          for (const sign of [-1, 1])
            for (let pair = 1; pair <= 7; pair++) {
              const t = (sign * pair + jitter) / 8;
              const u = clamp(x + Math.round(vx * t), w - 1),
                v = clamp(y + Math.round(vy * t), h - 1);
              const j = v * w + u;
              counts.set(j, 1 + (counts.get(j) ?? 0));
            }
          const bins = [{ pixel: i, mass: 1 / rx }];
          for (const [j, n] of counts) {
            const distance = Math.hypot(x - (j % w), y - Math.floor(j / w));
            const cone = (k: number) => Math.max(0, (radius(k) - distance) / radius(k));
            const front = (a: number, b: number) =>
              Math.max(0, 1 - Math.max(0, depth[a]! - depth[b]!) / depthExtent);
            const foreground = front(j, i) * cone(j);
            const background = front(i, j) * cone(i);
            const overlap = 2 * cylinder(distance, rx) * cylinder(distance, radius(j));
            bins.push({ pixel: j, mass: n * (foreground + background + overlap) });
          }
          const mass = bins.reduce((sum, b) => sum + b.mass, 0);
          for (let k = 0; k < 4; k++)
            out[4 * i + k] = bins.reduce((sum, b) => sum + color[4 * b.pixel + k]! * b.mass, 0) / mass;
        }
    }
  return out;
}
