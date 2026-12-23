const SAW = 0.5;
/** Strength of every point once the first `quarters` of the tower are sawn through: 0 for the last point under the cut. */
export function sawn(points: Float32Array, quarters: number) {
  return Float32Array.from({ length: points.length / 4 }, (_, i) => {
    const [x, y, z] = points.subarray(4 * i, 4 * i + 3), above = points[4 * i + 5]!;
    const quarter = z! < 0 ? (x! < 0 ? 0 : 1) : (x! < 0 ? 3 : 2);
    return quarter < quarters && Math.min(y!, above) <= SAW && Math.max(y!, above) > SAW ? 0 : 1;
  });
}

/** A bamboo tower on four leaning legs: rings and crossed braces between them, two decks, and a pointed roof. */
export function tower(spacing = 0.06) {
  const points: number[] = [], counts: number[] = [];
  const pole = (a: readonly number[], b: readonly number[], radius: number) => {
    const n = Math.max(3, Math.round(Math.hypot(...a.map((v, i) => v - b[i]!)) / spacing) + 1);
    for (let k = 0; k < n; k++) points.push(...a.map((v, i) => v + ((b[i]! - v) * k) / (n - 1)), radius);
    counts.push(n);
  };
  const LEG = 0.026, RING = 0.017, BRACE = 0.011, TOP = 2.6;
  /** Half the width of the tower at a height. */
  const half = (y: number) => 0.62 - 0.34 * (y / TOP) ** 0.8;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const levels = [0.36, 0.78, 1.2, 1.62, 2.04, 2.46];
  for (const [x, z] of corners) for (const [low, high] of [[0, 1.26], [1.14, TOP + 0.05]] as const) {
    // Two lengths to a leg, lashed side by side where they meet.
    const aside = low ? 2 * LEG : 0;
    pole([x * (half(low) - aside), low, z * half(low)], [x * (half(high) - aside), high, z * half(high)], LEG * (low ? 0.8 : 1));
  }
  for (const y of levels) for (const s of [-1, 1]) {
    const h = half(y), out = h + LEG + RING, over = h + 0.1;
    pole([-over, y, s * out], [over, y, s * out], RING);
    pole([s * out, y + 2 * RING, -over], [s * out, y + 2 * RING, over], RING);
  }
  for (let l = -1; l < levels.length - 1; l++) {
    const a = l < 0 ? 0.03 : levels[l]!, b = levels[l + 1]!, p = half(a), q = half(b);
    for (const s of [-1, 1]) for (const turn of [-1, 1]) {
      const inside = -LEG - BRACE * (turn > 0 ? 1 : 3);
      pole([-turn * p, a, s * (p + inside)], [turn * q, b, s * (q + inside)], BRACE);
      pole([s * (p + inside), a, -turn * p], [s * (q + inside), b, turn * q], BRACE);
    }
  }
  for (const y of [1.2, 2.46]) {
    // Slats rest on the upper pair of rings.
    const h = half(y), slats = 2 * Math.floor(h / 0.055);
    for (let k = 0; k <= slats; k++) pole([-h - 0.07, y + 3 * RING + 0.009, -h + (2 * h * k) / slats], [h + 0.07, y + 3 * RING + 0.009, -h + (2 * h * k) / slats], 0.009);
  }
  // Roof: rafters from a ring on four short posts to a point, thatched with thin canes.
  const eave = half(TOP) + 0.16, peak = TOP + 0.62, base = TOP + 0.08;
  for (const s of [-1, 1]) {
    pole([-eave, base, s * half(TOP)], [eave, base, s * half(TOP)], RING);
    pole([s * half(TOP), base + 2 * RING, -eave], [s * half(TOP), base + 2 * RING, eave], RING);
  }
  for (let k = 0; k < 44; k++) {
    const w = ((k + 0.5) / 44) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), r = eave / Math.max(Math.abs(c), Math.abs(s)) ** 0.7;
    pole([r * c, base + 0.02, r * s], [0.03 * c, peak, 0.03 * s], 0.008);
  }
  pole([0, peak - 0.3, 0], [0, peak + 0.34, 0], 0.009);
  return { points: Float32Array.from(points), counts };
}
