// Independent even-odd scan conversion: sample the parametric curves, not implicit patches.
export function reference(path: readonly (readonly (readonly number[])[])[], size: number) {
  const n = size * 8;
  const rows: number[][] = Array.from({ length: n }, () => []);
  let prev = path[0][0];
  function edge(p: readonly number[]) {
    const [x, y] = prev,
      [u, v] = p;
    for (
      let i = Math.max(0, Math.ceil(Math.min(y, v) * n - 0.5));
      i < Math.min(n, Math.ceil(Math.max(y, v) * n - 0.5));
      i++
    )
      rows[i].push(x + ((u - x) * ((i + 0.5) / n - y)) / (v - y));
    prev = p;
  }
  for (const controls of path)
    for (let i = 1; i <= 1024; i++) {
      const t = i / 1024;
      let pts = controls;
      while (pts.length > 1)
        pts = pts.slice(1).map((p, k) => [(1 - t) * pts[k][0] + t * p[0], (1 - t) * pts[k][1] + t * p[1]]);
      edge(pts[0]);
    }
  edge(path[0][0]);
  const result = new Float64Array(size * size);
  rows.forEach((xs, y) => {
    xs.sort((a, b) => a - b);
    for (let j = 0; j < xs.length; j += 2)
      for (
        let x = Math.max(0, Math.ceil(n * xs[j] - 0.5));
        x < Math.min(n, Math.ceil(n * xs[j + 1] - 0.5));
        x++
      )
        result[(y >> 3) * size + (x >> 3)] += 1 / 64;
  });
  return result;
}
