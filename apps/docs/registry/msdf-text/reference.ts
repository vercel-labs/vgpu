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
export function supersample(x: number, y: number, size: number) {
  let hits = 0;
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      const u = (1000 * (x + (i + 0.5) / 8)) / size,
        v = 1000 * (1 - (y + (j + 0.5) / 8) / size);
      let inside = false;
      for (const ring of contours)
        for (let k = 0; k < ring.length; k++) {
          const [a, b] = ring[k],
            [c, d] = ring[(k + 1) % ring.length];
          if (b > v !== d > v && u < a + ((v - b) * (c - a)) / (d - b)) inside = !inside;
        }
      if (inside) hits++;
    }
  return hits / 64;
}
export function coverage(rgb: number[], span: number) {
  return Math.min(1, Math.max(0, 0.5 + (rgb.slice().sort((a, b) => a - b)[1] - 0.5) * Math.max(span, 1)));
}
