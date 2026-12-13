export type LoopBlinnPoint = readonly [number, number];
export type LoopBlinnSegment = readonly LoopBlinnPoint[];
export interface LoopBlinnVertex {
  position: LoopBlinnPoint;
  klm: [number, number, number];
  mode: number;
}
type P = LoopBlinnPoint;
type Segment = LoopBlinnSegment;
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0];
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const length = (p: P) => Math.hypot(...p);
const eps = 1e-10;
function coefficients(p: Segment) {
  const u = sub(p[1], p[0]),
    v = sub(p[2], p[1]),
    w = sub(p[3], p[2]);
  const a = sub(sub(w, v), sub(v, u)),
    b = mix([0, 0], sub(v, u), 3),
    c = mix([0, 0], u, 3);
  const h = cross(a, b),
    j = cross(a, c),
    k = cross(b, c);
  // h is a determinant of two vectors (length²); the discriminant is length⁴.
  const scale = Math.max(...p.map((v) => length(sub(v, p[0]))));
  const atInfinity = Math.abs(h) <= eps * scale ** 2;
  return { a, b, c, h, j, k, atInfinity, disc: 3 * j * j - 4 * h * k };
}
export function loopBlinnClassify(p: Segment) {
  if (p.length < 2 || p.length > 4 || p.some((v) => v.length !== 2 || !v.every(Number.isFinite)))
    throw new RangeError('segment requires 2–4 finite xy controls');
  const vectors = p.map((v) => sub(v, p[0]));
  const axis = vectors.reduce((a, b) => (length(a) > length(b) ? a : b));
  const scale = length(axis);
  if (!scale) return 'point';
  if (vectors.every((v) => Math.abs(cross(v, axis)) <= eps * scale * scale)) return 'line';
  if (p.length === 3) return 'quadratic';
  const { a, h, j, k, disc, atInfinity } = coefficients(p);
  if (length(a) <= eps * scale) return 'quadratic';
  if (atInfinity || Math.abs(disc) <= eps * (3 * j * j + 4 * Math.abs(h * k))) return 'cusp';
  return disc > 0 ? 'serpentine' : 'loop';
}
// Products of linear factors in Bernstein form. Average over the three choices
// of which factor takes the other endpoint to get the interior coefficients.
function product(a: P, b: P, c: P) {
  return [
    a[0] * b[0] * c[0],
    (a[1] * b[0] * c[0] + a[0] * b[1] * c[0] + a[0] * b[0] * c[1]) / 3,
    (a[0] * b[1] * c[1] + a[1] * b[0] * c[1] + a[1] * b[1] * c[0]) / 3,
    a[1] * b[1] * c[1],
  ];
}
function factors(p: Segment, kind: string) {
  const { b, c, h, j, k, disc, atInfinity } = coefficients(p);
  const one: P = [1, 1];
  if (atInfinity) {
    // Cusp at infinity: translate t to remove the quadratic term.
    const shift = cross(b, c) / (3 * j);
    const x: P = [shift, 1 + shift];
    return { fields: [product(x, one, one), product(x, x, x), product(one, one, one)], cuts: [-shift] };
  }
  const mid = -j / (2 * h);
  const delta =
    kind === 'cusp' ? 0 : Math.sqrt(Math.abs(disc) / (kind === 'loop' ? 1 : 3)) / (2 * Math.abs(h));
  const cuts = [mid - delta, mid + delta];
  const [x, y] = cuts.map((r): P => {
    const s = Math.max(1, Math.abs(r));
    return [-r / s, (1 - r) / s];
  });
  return {
    cuts,
    fields: [
      product(x, y, one),
      product(x, x, kind === 'loop' ? y : x),
      product(y, y, kind === 'loop' ? x : y),
    ],
  };
}
function split(p: Segment, t: number) {
  const a = mix(p[0], p[1], t),
    b = mix(p[1], p[2], t),
    c = mix(p[2], p[3], t);
  const d = mix(a, b, t),
    e = mix(b, c, t),
    f = mix(d, e, t);
  return [
    [p[0], a, d, f],
    [f, e, c, p[3]],
  ];
}
/** Draw over zero with src=one-minus-dst, dst=one-minus-src for even-odd fill. */
export function loopBlinnTriangulate(path: readonly Segment[]): LoopBlinnVertex[] {
  const result: LoopBlinnVertex[] = [];
  if (!path.length) return result;
  const start = path[0][0];
  function emit(points: Segment, fields: number[][], mode: number) {
    if (cross(sub(points[1], points[0]), sub(points[2], points[0])) === 0) return;
    points.forEach((position, i) =>
      result.push({ position, klm: [fields[0][i], fields[1][i], fields[2][i]], mode }),
    );
  }
  const zeros = [0, 0, 0];
  function patch(p: Segment, depth: number) {
    const kind = loopBlinnClassify(p),
      end = p[p.length - 1];
    if (kind === 'point') return;
    if (kind === 'quadratic' && p.length === 4) {
      patch([p[0], mix(p[0], p[1], 1.5), end], depth + 1);
      return;
    }
    if (p.length === 4 && kind !== 'line') {
      const { fields, cuts } = factors(p, kind);
      // Do not let either branch of a double point cross an unsplit control hull.
      const cut = cuts.find((t) => t > 1e-6 && t < 1 - 1e-6);
      const edge = sub(end, p[0]);
      const left = cross(edge, sub(p[1], p[0])),
        right = cross(edge, sub(p[2], p[0]));
      const bend = cross(sub(p[1], p[0]), sub(p[2], p[1]));
      const turn = cross(sub(p[2], p[1]), sub(p[3], p[2]));
      if (depth < 12 && (cut !== undefined || left * right < 0 || bend * left > 0 || turn * right > 0)) {
        for (const half of split(p, cut ?? 0.5)) patch(half, depth + 1);
        return;
      }
      // Table 1: on a loop K=de, L=Kd, M=Ke. From the curve toward
      // its chord, the derivative of F=K³−LM has sign −sign(K): up to
      // positive factors it is −K(d²+de+e²). The analogous serpentine
      // factor is d²−de+e². Splitting keeps this sign constant. Evaluate
      // K on the *curve* at 1/2, not F on a possibly zero-length chord.
      const [a, b, c, d] = fields[0];
      const mode = a + 3 * b + 3 * c + d < 0 ? -3 : 3;
      for (const ids of [
        [0, 1, 2],
        [0, 2, 3],
      ])
        emit(
          ids.map((i) => p[i]),
          fields.map((row) => ids.map((i) => row[i])),
          mode,
        );
    } else if (kind === 'quadratic')
      emit(
        p,
        [
          [0, 0.5, 1],
          [0, 0, 1],
          [1, 1, 1],
        ],
        2,
      );
    emit([start, p[0], end], [zeros, zeros, zeros], 0);
  }
  path.forEach((p, i) => {
    if (i && (!p.length || length(sub(p[0], path[i - 1].at(-1)!)) !== 0))
      throw new RangeError('path has a gap');
    patch(p, 0);
  });
  return result;
}
