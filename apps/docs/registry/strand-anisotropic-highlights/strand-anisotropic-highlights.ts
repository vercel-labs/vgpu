type Direction = readonly [number, number, number];

/** Unit tangent tilted towards the outward normal for positive shifts. */
export function strandShiftTangentCpu(t: Direction, n: Direction, shift: number): Direction {
  const x = t[0] + shift * n[0];
  const y = t[1] + shift * n[1];
  const z = t[2] + shift * n[2];
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

/** Sine of the angle between two unit vectors, via their cross product. */
export function strandDiffuseCpu(t: Direction, l: Direction): number {
  return Math.hypot(t[1]*l[2] - t[2]*l[1], t[2]*l[0] - t[0]*l[2], t[0]*l[1] - t[1]*l[0]);
}

export function strandSpecularCpu(t: Direction, h: Direction, exponent: number): number {
  const u = Math.max(0, Math.min(1, 1 + t[0]*h[0] + t[1]*h[1] + t[2]*h[2]));
  return u*u*(3 - 2*u) * strandDiffuseCpu(t, h) ** exponent;
}
