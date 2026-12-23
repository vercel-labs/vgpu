/** A trefoil knot of square-cut timber: positions, normals and triangles, metres, standing on y = 0. */
export function knot(around = 420, sides = 24, size = 0.105, thick = 0.040) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  const curve = (t: number) => {
    const r = size * (2 + Math.cos(3 * t));
    return [r * Math.cos(2 * t), r * Math.sin(2 * t) + 3 * size + thick + 0.04, 1.25 * size * Math.sin(3 * t)] as const;
  };
  const sub = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v - b[i]!);
  const unit = (a: readonly number[]) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const cross = (a: readonly number[], b: readonly number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  for (let i = 0; i < around; i++) {
    const t = (i / around) * 2 * Math.PI, p = curve(t);
    const along = unit(sub(curve(t + 0.01), curve(t - 0.01)));
    const n = unit(cross(along, cross([p[0], p[1] - 3 * size - thick, 0], along))), b = cross(along, n);
    for (let k = 0; k < sides; k++) {
      const w = (k / sides) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w);
      // A rounded square section.
      const r = thick / (c ** 6 + s ** 6) ** (1 / 6);
      const q = [0, 1, 2].map((a) => n[a]! * c * r + b[a]! * s * r);
      const m = [0, 1, 2].map((a) => n[a]! * Math.sign(c) * Math.abs(c) ** 5 + b[a]! * Math.sign(s) * Math.abs(s) ** 5);
      positions.push(...q.map((v, a) => v + p[a]!));
      normals.push(...unit(m));
      const at = i * sides + k, next = ((i + 1) % around) * sides + k, turn = (k + 1) % sides - k;
      indices.push(at, next, at + turn, next, next + turn, at + turn);
    }
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) };
}
