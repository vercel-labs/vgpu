import type { Vec3 } from './bodies';

/** Six numbers a vertex. For stones: which corner it belongs to, and its normal. */
export interface Mesh { readonly vertices: Float32Array<ArrayBuffer>; readonly indices: Uint32Array<ArrayBuffer> }
const { cos, hypot, PI, sin, tan } = Math;
const mesh = (vertices: number[], indices: number[]): Mesh => ({ vertices: new Float32Array(vertices), indices: new Uint32Array(indices) });

/**
 * A box whose edges are rounded in `segments` steps. The shader puts a vertex at
 * corner (half - bevel) + normal bevel, so one mesh serves every size of stone.
 */
export function roundedBox(segments: number): Mesh {
  const steps: [number, number][] = [], vertices: number[] = [], indices: number[] = [];
  for (let i = 0; i <= segments; i++) steps.push([-1, -tan((PI / 4) * (1 - i / segments))]);
  for (let i = 0; i <= segments; i++) steps.push([1, tan((PI / 4) * (i / segments))]);
  const n = steps.length;
  for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
    const base = vertices.length / 6, u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const [cv, tv] of steps) for (const [cu, tu] of steps) {
      const corner = [0, 0, 0], normal = [0, 0, 0], l = hypot(1, tu, tv);
      [corner[axis], corner[u], corner[v]] = [side, cu, cv];
      [normal[axis], normal[u], normal[v]] = [side / l, tu / l, tv / l];
      vertices.push(...corner, ...normal);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = base + j * n + i, b = a + 1, c = a + n, d = c + 1;
      indices.push(...(side > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]));
    }
  }
  return mesh(vertices, indices);
}

/** Six faces and nothing else, for stones a few pixels wide. */
export function plainBox(): Mesh {
  const vertices: number[] = [], indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
    const base = vertices.length / 6;
    for (const [cu, cv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const corner = [0, 0, 0], normal = [0, 0, 0];
      corner[axis] = normal[axis] = side;
      corner[(axis + 1) % 3] = cu;
      corner[(axis + 2) % 3] = cv;
      vertices.push(...corner, ...normal);
    }
    indices.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => base + i));
  }
  return mesh(vertices, indices);
}

/** A torch, turned on a lathe: iron foot, shaft, iron cup and pitch head, as fractions of its half extents. */
export function torchMesh([rx, ry]: Vec3, sides = 10): Mesh {
  const profile = [[-1, 0], [-1, 0.1], [-0.95, 0.098], [-0.88, 0.052], [-0.8, 0.036], [0.3, 0.05], [0.32, 0.074], [0.46, 0.088], [0.57, 0.094], [0.59, 0.076], [0.74, 0.09], [0.88, 0.076], [0.97, 0.042], [1, 0]] as const;
  const vertices: number[] = [], indices: number[] = [];
  for (let k = 1; k < profile.length; k++) {
    const [y0, r0] = profile[k - 1]!, [y1, r1] = profile[k]!, dy = (y1 - y0) * ry, dr = r1 - r0, l = hypot(dy, dr) || 1, base = vertices.length / 6;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 2 * PI, c = cos(a), s = sin(a);
      for (const [y, r] of [[y0, r0], [y1, r1]] as const) vertices.push((r * c) / rx, y, (r * s) / rx, (c * dy) / l, -dr / l, (s * dy) / l);
    }
    for (let i = 0; i < sides; i++) { const a = base + i * 2; indices.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  return mesh(vertices, indices);
}

/** A pine one metre tall: six skirts of drooping branches on a trunk, flat shaded, as fractions of its trunk. */
export function pineMesh([rx, ry]: Vec3, tiers = 6, points = 9): Mesh {
  const vertices: number[] = [], indices: number[] = [], n = points * 2;
  const triangle = (...corners: readonly [Vec3, Vec3, Vec3]) => {
    const [a, b, c] = corners, [ux, uy, uz] = b.map((v, i) => v - a[i]!) as [number, number, number], [vx, vy, vz] = c.map((v, i) => v - a[i]!) as [number, number, number];
    const k = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = hypot(...k) || 1;
    for (const p of corners) { indices.push(vertices.length / 6); vertices.push(p[0] / rx, p[1] / ry, p[2] / rx, ...k.map((v) => v / l)); }
  };
  const at = (r: number, y: number, a: number): Vec3 => [r * cos(a), y - 0.5, -r * sin(a)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * PI, b = ((i + 1) / 6) * 2 * PI;
    triangle(at(0.032, 0, a), at(0.032, 0, b), at(0.024, 0.3, b));
    triangle(at(0.032, 0, a), at(0.024, 0.3, b), at(0.024, 0.3, a));
  }
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), wide = 0.235 * (1 - 0.74 * f), low = 0.13 + 0.62 * f ** 0.94, high = low + 0.30 - 0.05 * f;
    const branch = (j: number) => {
      const long = j % 2 === 0, a = (j / n) * 2 * PI + t * 1.1, r = wide * (long ? 1 : 0.7) * (1 + 0.09 * sin(j * 2.7 + t * 5));
      return { middle: at(r * 0.52, low + (high - low) * 0.42, a), tip: at(r, low + (long ? -0.018 : 0.03), a) };
    };
    for (let i = 0; i < n; i++) {
      const p = branch(i), q = branch(i + 1);
      triangle(at(0, high, 0), p.middle, q.middle);
      triangle(p.middle, p.tip, q.tip);
      triangle(p.middle, q.tip, q.middle);
      triangle(q.tip, p.tip, at(0.02, low + 0.05, 0)); // underneath
    }
  }
  return mesh(vertices, indices);
}
