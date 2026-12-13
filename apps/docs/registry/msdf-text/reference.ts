// Geist SemiBold A, unhinted outline in 1000 units/em (OFL.txt). All edges are straight.
const contours = [
  [
    [279, 710],
    [438, 710],
    [694, 0],
    [558, 0],
    [499, 168],
    [218, 168],
    [159, 0],
    [23, 0],
  ],
  [
    [461, 279],
    [359, 579],
    [256, 279],
  ],
];
// Geist SemiBold O: TrueType off-curve controls have implied midpoint joins.
function oval(start: number[], controls: number[][], perArc: number) {
  const ring = [start];
  for (let i = 0; i < controls.length; i += perArc + 1) {
    for (let k = 0; k < perArc; k++) {
      const b = controls[i + k],
        c = controls[i + k + 1];
      const end = k === perArc - 1 ? c : b.map((v, j) => (v + c[j]) / 2);
      const a = ring.at(-1)!;
      for (let n = 1; n <= 16; n++) {
        const t = n / 16;
        ring.push(a.map((v, j) => v * (1 - t) ** 2 + 2 * t * (1 - t) * b[j] + t * t * end[j]));
      }
    }
  }
  return ring;
}
const roundContours = [
  oval(
    [382, -16],
    [
      [277, -16],
      [125, 73],
      [43, 240],
      [43, 354],
      [43, 468],
      [125, 636],
      [277, 726],
      [382, 726],
      [487, 726],
      [640, 636],
      [721, 468],
      [721, 354],
      [721, 240],
      [640, 73],
      [487, -16],
      [382, -16],
    ],
    3,
  ),
  oval(
    [382, 97],
    [
      [478, 97],
      [586, 233],
      [586, 354],
      [586, 476],
      [478, 613],
      [382, 613],
      [286, 613],
      [178, 476],
      [178, 354],
      [178, 233],
      [286, 97],
      [382, 97],
    ],
    2,
  ),
];
// Mark centres within one pixel of the outline independently of atlas values.
export function edgeCoverage(glyph: string, size: number) {
  const ref = new Map<number, number>();
  const rows: number[][] = Array.from({ length: size * 16 }, () => []);
  for (const ring of glyph === 'A' ? contours : roundContours)
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = ring[i],
        [c, d] = ring[(i + 1) % ring.length];
      const x = (a * size) / 1000,
        y = size - (b * size) / 1000,
        u = (c * size) / 1000,
        v = size - (d * size) / 1000;
      const dx = u - x,
        dy = v - y;
      if (!dx && !dy) continue;
      for (let j = 0; j < rows.length; j++) {
        const sy = (j + 0.5) / 16;
        if (y > sy !== v > sy) rows[j].push(x + (dx * (sy - y)) / dy);
      }
      for (let j = Math.max(0, Math.floor(Math.min(y, v) - 1)); j < Math.min(size, Math.max(y, v) + 1); j++)
        for (
          let k = Math.max(0, Math.floor(Math.min(x, u) - 1));
          k < Math.min(size, Math.max(x, u) + 1);
          k++
        ) {
          const xx = k + 0.5 - x,
            yy = j + 0.5 - y,
            t = Math.min(1, Math.max(0, (xx * dx + yy * dy) / (dx * dx + dy * dy)));
          if (Math.hypot(xx - t * dx, yy - t * dy) <= 1) ref.set(j * size + k, 0);
        }
    }
  rows.forEach((xs, j) => {
    xs.sort((a, b) => a - b);
    for (let i = 0; i < xs.length; i += 2)
      for (let k = Math.ceil(xs[i] * 16 - 0.5); k < xs[i + 1] * 16 - 0.5; k++) {
        const id = (j >> 4) * size + (k >> 4);
        if (ref.has(id)) ref.set(id, ref.get(id)! + 1 / 256);
      }
  });
  return ref;
}
export function coverage(rgb: number[], span: number) {
  return Math.min(1, Math.max(0, 0.5 + (rgb.slice().sort((a, b) => a - b)[1] - 0.5) * Math.max(span, 1)));
}
