// Rusinkiewicz (2004), §§3.1–3.4. Convex outward surfaces have positive curvature.
type V = readonly number[];
export interface SuggestiveContourCurvature {
  u: V;
  v: V;
  k1: number;
  k2: number;
  /** Symmetric tensor in the principal basis: uuu, uuv, uvv, vvv. */
  derivative: V;
}
export interface SuggestiveContourVertex extends SuggestiveContourCurvature {
  normal: V;
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const add = (a: V, b: V, s = 1) => a.map((x, i) => x + s * b[i]);
const unit = (a: V) => {
  const l = Math.hypot(...a);
  return l ? a.map((x) => x / l) : [0, 0, 1];
};
function basis(normal: V) {
  const u = unit(cross(Math.abs(normal[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], normal));
  return { normal, u, v: cross(normal, u) };
}
type Basis = ReturnType<typeof basis>;
// Parallel transport the new first axis to the old plane by the shortest rotation.
// Then contract each tensor slot with the two columns of the in-plane rotation.
function rotate(t: V, from: Basis, to: Basis) {
  const d = 1 + dot(from.normal, to.normal);
  const axis = d < 1e-10 ? to.u : add(to.u, add(from.normal, to.normal), -dot(to.u, from.normal) / d);
  const x = dot(axis, from.u),
    y = dot(axis, from.v),
    len = Math.hypot(x, y) || 1;
  const c = x / len,
    s = y / len;
  return t.map((_, j) => {
    let row = t;
    for (let k = 0; k < t.length - 1; k++) {
      const a = k < j ? -s : c,
        b = k < j ? c : s;
      row = row.slice(1).map((z, i) => a * row[i] + b * z);
    }
    return row[0];
  });
}
// For each edge, fit T[i] dx + T[i+1] dy = delta[i]. The normal
// equations are symmetric tridiagonal for both II (3 unknowns) and C (4).
function fit(edges: V[], field: V[], face: Basis) {
  const n = field[0].length + 1;
  const diag = Array<number>(n).fill(0),
    off = diag.slice(),
    rhs = diag.slice();
  edges.forEach((e, j) => {
    const x = dot(e, face.u),
      y = dot(e, face.v);
    field[j].forEach((a, i) => {
      const delta = field[(j + 1) % 3][i] - a;
      diag[i] += x * x;
      diag[i + 1] += y * y;
      off[i] += x * y;
      rhs[i] += x * delta;
      rhs[i + 1] += y * delta;
    });
  });
  for (let i = 1; i < n; i++) {
    const m = off[i - 1] / diag[i - 1];
    diag[i] -= m * off[i - 1];
    rhs[i] -= m * rhs[i - 1];
  }
  for (let i = n - 1; i >= 0; i--) rhs[i] = (rhs[i] - off[i] * (rhs[i + 1] ?? 0)) / diag[i];
  return rhs;
}

/** Packed xyz positions, consistently wound indexed triangles. No mutation or welding. */
export function meshCurvature(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>
): SuggestiveContourVertex[] {
  if (positions.length % 3 || indices.length % 3)
    throw new RangeError('Expected xyz and triangle triples');
  const points = Array.from({ length: positions.length / 3 }, (_, i) => {
    const p = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
    if (!p.every(Number.isFinite)) throw new RangeError('Non-finite position');
    return p;
  });
  const normals = points.map(() => [0, 0, 0]);
  const weights = points.map(() => 0);
  const faces: { ids: number[]; edges: V[]; areas: number[]; frame: Basis }[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const ids = [indices[i], indices[i + 1], indices[i + 2]];
    if (ids.some((j) => !Number.isInteger(j) || j < 0 || j >= points.length))
      throw new RangeError('Invalid vertex index');
    const edges = ids.map((id, j) => add(points[ids[(j + 1) % 3]], points[id], -1));
    const area = cross(edges[0], edges[1]),
      twice = Math.hypot(...area);
    const lengths = edges.map((e) => dot(e, e));
    if (twice <= 1e-10 * Math.max(...lengths)) continue;
    const cot = edges.map((e, j) => -dot(e, edges[(j + 2) % 3]) / twice);
    const obtuse = cot.findIndex((c) => c < 0);
    const areas = ids.map((id, j) => {
      const prev = (j + 2) % 3,
        next = (j + 1) % 3;
      normals[id] = add(normals[id], area, 1 / (lengths[j] * lengths[prev]));
      // Mixed Voronoi areas; split an obtuse triangle 1/2, 1/4, 1/4.
      const w =
        obtuse >= 0
          ? twice / (obtuse === j ? 4 : 8)
          : (lengths[j] * cot[prev] + lengths[prev] * cot[next]) / 8;
      weights[id] += w;
      return w;
    });
    faces.push({ ids, edges, areas, frame: basis(unit(area)) });
  }
  const frames = normals.map((n) => basis(unit(n)));
  function estimate(rank: 2 | 3, second?: number[][]) {
    const sum = points.map(() => Array<number>(rank + 1).fill(0));
    for (const { ids, edges, areas, frame } of faces) {
      const field = ids.map((id) =>
        second
          ? rotate(second[id], frames[id], frame)
          : [dot(frames[id].normal, frame.u), dot(frames[id].normal, frame.v)]
      );
      const tensor = fit(edges, field, frame);
      ids.forEach((id, j) => {
        sum[id] = add(sum[id], rotate(tensor, frame, frames[id]), areas[j] / weights[id]);
      });
    }
    return sum;
  }
  const second = estimate(2),
    third = estimate(3, second);
  return frames.map((frame, i) => {
    const [a, b, d] = second[i],
      angle = 0.5 * Math.atan2(2 * b, a - d);
    const u = add(
      frame.u.map((x) => x * Math.cos(angle)),
      frame.v,
      Math.sin(angle)
    );
    const principal = { normal: frame.normal, u, v: cross(frame.normal, u) };
    const mid = (a + d) / 2,
      r = Math.hypot((a - d) / 2, b);
    return { ...principal, k1: mid + r, k2: mid - r, derivative: rotate(third[i], frame, principal) };
  });
}
function radial(n: V, view: V, c: SuggestiveContourCurvature) {
  const z = dot(n, view),
    x = dot(c.u, view),
    y = dot(c.v, view),
    r = Math.hypot(x, y);
  if (r <= 1e-6 * Math.abs(z)) return null;
  return { a: x / r, b: y / r, cot: z / r };
}
export function suggestiveContourValue(normal: V, view: V, c: SuggestiveContourCurvature) {
  const w = radial(normal, view, c);
  return w ? c.k1 * w.a * w.a + c.k2 * w.b * w.b : 0;
}
export function suggestiveContourTest(
  normal: V,
  view: V,
  c: SuggestiveContourCurvature,
  threshold: number
) {
  const w = radial(normal, view, c);
  if (!w) return { derivative: 0, accepted: false };
  const { a, b, cot } = w,
    [p, q, r, s] = c.derivative;
  const derivative =
    p * a ** 3 +
    3 * q * a * a * b +
    3 * r * a * b * b +
    s * b ** 3 -
    2 * ((c.k1 - c.k2) * a * b) ** 2 * cot;
  return { derivative, accepted: cot > 0 && derivative > Math.max(0, threshold) * (1 + cot * cot) };
}
