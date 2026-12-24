/**
 * Ties every point of a detailed surface to the closest place on a coarse one: a triangle and the weights of
 * its second and third corner. Triangles that face away from the point's normal are used only when nothing
 * else is near, so the two sides of a thin ear stay apart.
 */
export function attachPoints(
  points: Float32Array,
  normals: Float32Array,
  positions: Float32Array,
  indices: Uint32Array,
  cell: number
) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, positions[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, positions[i]!);
  }
  const size = lo.map((l, a) => Math.max(1, Math.ceil((hi[a]! - l) / cell)));
  const slot = (x: number, a: number) => Math.min(size[a]! - 1, Math.max(0, Math.floor((x - lo[a]!) / cell)));
  // Triangles by the cells their boxes touch, counted first and then filled.
  const count = indices.length / 3;
  const start = new Uint32Array(size[0]! * size[1]! * size[2]! + 1);
  const span = new Int32Array(6);
  function touch(t: number, visit: (c: number) => void) {
    for (let a = 0; a < 3; a++) {
      const v = [0, 1, 2].map((k) => positions[3 * indices[3 * t + k]! + a]!);
      span[a] = slot(Math.min(...v), a);
      span[a + 3] = slot(Math.max(...v), a);
    }
    for (let z = span[2]!; z <= span[5]!; z++)
      for (let y = span[1]!; y <= span[4]!; y++)
        for (let x = span[0]!; x <= span[3]!; x++) visit(x + size[0]! * (y + size[1]! * z));
  }
  for (let t = 0; t < count; t++) touch(t, (c) => start[c + 1]!++);
  for (let c = 1; c < start.length; c++) start[c]! += start[c - 1]!;
  const list = new Uint32Array(start[start.length - 1]!);
  const next = start.slice();
  for (let t = 0; t < count; t++)
    touch(t, (c) => {
      list[next[c]!++] = t;
    });

  const n = points.length / 3;
  const triangle = new Uint32Array(n);
  const weights = new Float32Array(2 * n);
  const seen = new Uint32Array(count);
  let stamp = 0;
  const reach = Math.max(...size);
  const e = [0, 0, 0];
  const f = [0, 0, 0];
  const d = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = [points[3 * i]!, points[3 * i + 1]!, points[3 * i + 2]!];
    const home = p.map((x, a) => slot(x, a));
    let best = Infinity;
    stamp++;
    // How far the point is from the nearest wall of its cell: everything closer than that is in the cell.
    let wall = Infinity;
    for (let a = 0; a < 3; a++) {
      const inside = p[a]! - lo[a]! - home[a]! * cell;
      wall = Math.min(wall, Math.max(0, inside), Math.max(0, cell - inside));
    }
    for (let ring = 0; ring < reach; ring++) {
      if (ring > 0 && best <= (wall + (ring - 1) * cell) ** 2) break;
      for (let z = home[2]! - ring; z <= home[2]! + ring; z++) {
        if (z < 0 || z >= size[2]!) continue;
        for (let y = home[1]! - ring; y <= home[1]! + ring; y++) {
          if (y < 0 || y >= size[1]!) continue;
          const edge = Math.abs(z - home[2]!) === ring || Math.abs(y - home[1]!) === ring;
          for (let x = home[0]! - ring; x <= home[0]! + ring; x += edge || ring === 0 ? 1 : 2 * ring) {
            if (x < 0 || x >= size[0]!) continue;
            const c = x + size[0]! * (y + size[1]! * z);
            for (let k = start[c]!; k < start[c + 1]!; k++) {
              const t = list[k]!;
              if (seen[t] === stamp) continue;
              seen[t] = stamp;
              const [a, b, g] = [3 * indices[3 * t]!, 3 * indices[3 * t + 1]!, 3 * indices[3 * t + 2]!];
              for (let q = 0; q < 3; q++) {
                e[q] = positions[b + q]! - positions[a + q]!;
                f[q] = positions[g + q]! - positions[a + q]!;
                d[q] = p[q]! - positions[a + q]!;
              }
              const [u, v] = closest(e, f, d);
              let distance = 0;
              for (let q = 0; q < 3; q++) distance += (d[q]! - u * e[q]! - v * f[q]!) ** 2;
              const facing =
                normals[3 * i]! * (e[1]! * f[2]! - e[2]! * f[1]!) +
                normals[3 * i + 1]! * (e[2]! * f[0]! - e[0]! * f[2]!) +
                normals[3 * i + 2]! * (e[0]! * f[1]! - e[1]! * f[0]!);
              if (facing <= 0) distance += 4 * cell * cell;
              if (distance < best) {
                best = distance;
                triangle[i] = t;
                weights[2 * i] = u;
                weights[2 * i + 1] = v;
              }
            }
          }
        }
      }
    }
  }
  return { triangle, weights };
}

const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** The (u, v) of the point u e + v f of the triangle (0, e, f) closest to d. */
function closest(e: number[], f: number[], d: number[]): [number, number] {
  const [ee, ef, ff, ed, fd] = [dot(e, e), dot(e, f), dot(f, f), dot(e, d), dot(f, d)];
  const area = ee * ff - ef * ef;
  if (area > 0) {
    const u = (ff * ed - ef * fd) / area;
    const v = (ee * fd - ef * ed) / area;
    if (u >= 0 && v >= 0 && u + v <= 1) return [u, v];
  }
  // Outside: the best of the closest points on the three edges.
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const along = clamp(ed / (ee || 1));
  const up = clamp(fd / (ff || 1));
  const across = clamp((ee - ef - ed + fd) / (ee - 2 * ef + ff || 1));
  const choices: [number, number][] = [
    [along, 0],
    [0, up],
    [1 - across, across],
  ];
  // |u e + v f - d|^2 without the constant |d|^2.
  const cost = ([u, v]: [number, number]) => u * u * ee + 2 * u * v * ef + v * v * ff - 2 * (u * ed + v * fd);
  return choices.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}
