/** Triangles with one normal and one pair of texture coordinates per vertex. */
export interface MisShape {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}
type Point = [number, number, number];
type Flat = [number, number];
const { PI, cos, sin, hypot } = Math;
const TAU = 2 * PI;

function builder() {
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  return {
    add(p: Point, n: Point, uv: Flat) {
      const length = hypot(...n) || 1;
      positions.push(...p);
      normals.push(n[0] / length, n[1] / length, n[2] / length);
      uvs.push(...uv);
      return positions.length / 3 - 1;
    },
    /** Two rows of vertices of the same length, joined by triangles that face outward. */
    join(a: readonly number[], b: readonly number[]) {
      for (let i = 0; i + 1 < a.length; i++) indices.push(a[i]!, b[i]!, b[i + 1]!, a[i]!, b[i + 1]!, a[i + 1]!);
    },
    triangle: (a: number, b: number, c: number) => indices.push(a, b, c),
    done: (): MisShape => ({
      positions: Float32Array.from(positions),
      normals: Float32Array.from(normals),
      uvs: Float32Array.from(uvs),
      indices: Uint32Array.from(indices),
    }),
  };
}

/** Round off the corners of a section with short arcs, so every edge catches a line of light. */
export function misSection(points: readonly Flat[], radius: number, steps = 4): Flat[] {
  return points.flatMap((p, i) => {
    const a = points[i - 1],
      b = points[i + 1];
    if (!a || !b) return [p];
    const la = hypot(a[0] - p[0], a[1] - p[1]),
      lb = hypot(b[0] - p[0], b[1] - p[1]);
    const r = Math.min(radius, la * 0.45, lb * 0.45);
    const from: Flat = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la],
      to: Flat = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
    return Array.from({ length: steps + 1 }, (_, k): Flat => {
      const t = k / steps,
        s = 1 - t;
      return [s * s * from[0] + 2 * s * t * p[0] + t * t * to[0], s * s * from[1] + 2 * s * t * p[1] + t * t * to[1]];
    });
  });
}

/**
 * Turn a section (radius, height), listed from the bottom outside up and in, around the y axis. u is
 * the angle, counted `repeat` times around, so brush marks follow the turn; v follows the section.
 */
export function misTurned(section: readonly Flat[], sides = 96, repeat = 1): MisShape {
  const mesh = builder();
  const lengths = [0];
  for (let i = 1; i < section.length; i++)
    lengths.push(lengths[i - 1]! + hypot(section[i]![0] - section[i - 1]![0], section[i]![1] - section[i - 1]![1]));
  const total = lengths.at(-1)!;
  let last: number[] | undefined;
  for (let i = 0; i + 1 < section.length; i++) {
    const direction = (k: number): Flat => {
      const a = section[k],
        b = section[k + 1];
      if (!a || !b) return [0, 0];
      const l = hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    const own = direction(i);
    const ring = (at: number, other: Flat) => {
      // Share the normal with the next stretch unless the section turns sharply there.
      const smooth = own[0] * other[0] + own[1] * other[1] > 0.8;
      const d = smooth ? [own[0] + other[0], own[1] + other[1]] : own;
      const [r, y] = section[at]!;
      return Array.from({ length: sides + 1 }, (_, j) => {
        const a = (TAU * j) / sides;
        return mesh.add(
          [r * cos(a), y, r * sin(a)],
          [d[1]! * cos(a), -d[0]!, d[1]! * sin(a)],
          [(repeat * j) / sides, lengths[at]! / total],
        );
      });
    };
    last = ring(i, direction(i - 1));
    mesh.join(last, ring(i + 1, direction(i + 1)));
  }
  return mesh.done();
}

/** A flat disc that faces up. u and v lie across it like on a photograph, not around it. */
export function misDisc(radius: number, sides = 96): MisShape {
  const mesh = builder();
  const centre = mesh.add([0, 0, 0], [0, 1, 0], [0.5, 0.5]);
  const rim = Array.from({ length: sides + 1 }, (_, j) => {
    const a = (TAU * j) / sides;
    return mesh.add([radius * cos(a), 0, radius * sin(a)], [0, 1, 0], [0.5 + cos(a) / 2, 0.5 + sin(a) / 2]);
  });
  for (let j = 0; j < sides; j++) mesh.triangle(centre, rim[j + 1]!, rim[j]!);
  return mesh.done();
}

/** A flat rectangle that faces up. Maps cover it once per `tile` units, or exactly once without it. */
export function misSheet(width: number, depth: number, tile?: number): MisShape {
  const mesh = builder();
  const corner = (x: number, z: number) =>
    mesh.add([(x - 0.5) * width, 0, (z - 0.5) * depth], [0, 1, 0], tile ? [(x * width) / tile, (z * depth) / tile] : [x, z]);
  const [a, b, c, d] = [corner(0, 0), corner(0, 1), corner(1, 1), corner(1, 0)];
  mesh.triangle(a, b, c);
  mesh.triangle(a, c, d);
  return mesh.done();
}

/**
 * A slab with rounded corners and edges, centred on x and z and standing on y = 0. Maps are laid on
 * from above and around the sides at `scale` repeats per unit, with u along the longer way.
 */
export function misSlab([width, height, depth]: Point, corner: number, edge: number, scale = 1): MisShape {
  const mesh = builder();
  const outline: { at: Flat; out: Flat; along: number }[] = [];
  const arc = 10;
  let along = 0;
  for (const [sx, sz, start] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ] as const)
    for (let k = 0; k <= arc; k++) {
      const a = ((start + k / arc) * PI) / 2;
      const at: Flat = [sx * (width / 2 - corner) + corner * cos(a), sz * (depth / 2 - corner) + corner * sin(a)];
      const last = outline.at(-1);
      if (last) along += hypot(at[0] - last.at[0], at[1] - last.at[1]);
      outline.push({ at, out: [cos(a), sin(a)], along });
    }
  const first = outline[0]!,
    end = outline.at(-1)!;
  outline.push({ ...first, along: along + hypot(first.at[0] - end.at[0], first.at[1] - end.at[1]) });
  const steps = 5;
  const section: { inset: number; y: number; out: number; up: number }[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = -PI / 2 + ((k / steps) * PI) / 2;
    section.push({ inset: edge * (1 - cos(a)), y: edge * (1 + sin(a)), out: cos(a), up: sin(a) });
  }
  for (let k = 0; k <= steps; k++) {
    const a = ((k / steps) * PI) / 2;
    section.push({ inset: edge * (1 - cos(a)), y: height - edge * (1 - sin(a)), out: cos(a), up: sin(a) });
  }
  let last: number[] | undefined;
  for (const { inset, y, out, up } of section) {
    const ring = outline.map((o) =>
      mesh.add(
        [o.at[0] - inset * o.out[0], y, o.at[1] - inset * o.out[1]],
        [out * o.out[0], up, out * o.out[1]],
        [o.along * scale, (height - y) * scale],
      ),
    );
    if (last) mesh.join(last, ring);
    last = ring;
  }
  for (const [y, up] of [
    [height, 1],
    [0, -1],
  ] as const) {
    const centre = mesh.add([0, y, 0], [0, up, 0], [0, 0]);
    const rim = outline.map((o) => {
      const p: Flat = [o.at[0] - edge * o.out[0], o.at[1] - edge * o.out[1]];
      return mesh.add([p[0], y, p[1]], [0, up, 0], [p[0] * scale, p[1] * scale]);
    });
    for (let j = 0; j + 1 < rim.length; j++)
      if (up > 0) mesh.triangle(centre, rim[j + 1]!, rim[j]!);
      else mesh.triangle(centre, rim[j]!, rim[j + 1]!);
  }
  return mesh.done();
}

/** A round tube through the given points. */
export function misTube(points: readonly Point[], radius: number, { sides = 20, steps = 10 } = {}): MisShape {
  const mesh = builder();
  const path: Point[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const t = k / steps;
      path.push(
        [0, 1, 2].map(
          (n) =>
            0.5 *
            (2 * b[n]! +
              (c[n]! - a[n]!) * t +
              (2 * a[n]! - 5 * b[n]! + 4 * c[n]! - d[n]!) * t * t +
              (3 * b[n]! - a[n]! - 3 * c[n]! + d[n]!) * t * t * t),
        ) as Point,
      );
    }
  }
  const unit = (v: Point): Point => {
    const l = hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let side: Point = [1, 0, 0];
  let last: number[] | undefined;
  let along = 0;
  path.forEach((p, i) => {
    const before = path[Math.max(0, i - 1)]!,
      after = path[Math.min(path.length - 1, i + 1)]!;
    const forward = unit([after[0] - before[0], after[1] - before[1], after[2] - before[2]]);
    // Carry the last ring's direction along. If the tube now runs that way, start from another.
    let turned = cross(forward, side);
    if (hypot(...turned) < 1e-3) turned = cross(forward, Math.abs(forward[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]);
    const up = unit(turned);
    side = unit(cross(up, forward));
    along += i ? hypot(p[0] - before[0], p[1] - before[1], p[2] - before[2]) : 0;
    const ring = Array.from({ length: sides + 1 }, (_, j) => {
      const a = (TAU * j) / sides;
      const out = [0, 1, 2].map((k) => cos(a) * side[k]! - sin(a) * up[k]!) as Point;
      return mesh.add([p[0] + radius * out[0], p[1] + radius * out[1], p[2] + radius * out[2]], out, [j / sides, along]);
    });
    if (last) mesh.join(last, ring);
    last = ring;
  });
  return mesh.done();
}

/** A flat outline in the xy plane, seen from both sides. For things that only cast shadows. */
export function misOutline(points: readonly Flat[]): MisShape {
  const mesh = builder();
  const [x, y] = [0, 1].map((k) => points.reduce((s, p) => s + p[k]!, 0) / points.length) as Flat;
  const centre = mesh.add([x, y, 0], [0, 0, 1], [0, 0]);
  const rim = points.map((p) => mesh.add([p[0], p[1], 0], [0, 0, 1], [0, 0]));
  rim.forEach((a, i) => mesh.triangle(centre, a, rim[(i + 1) % rim.length]!));
  return mesh.done();
}
