/** Independent oracle: each connected island of sparse corners cuts out one polygon.
 * A polygon with k boundary crossings needs k - 2 triangles, regardless of diagonal. */
export function marchingCubesReference(values: number[], level: number) {
  const inside = values.map(value => value >= level);
  const count = inside.filter(Boolean).length;
  const sparse = count < 4 || (count === 4 && !inside[7]);
  const remaining = new Set(inside.flatMap((bit, i) => bit === sparse ? [i] : []));
  let islands = 0;
  function visit(i: number) {
    if (!remaining.delete(i)) return;
    for (const step of [1, 2, 4]) visit(i ^ step);
  }
  for (const i of remaining) {
    islands++;
    visit(i);
  }
  const points: number[][] = [];
  for (let a = 0; a < 8; a++) {
    for (const step of [1, 2, 4]) {
      const b = a + step;
      if ((a & step) || inside[a] === inside[b]) continue;
      const da = Math.abs(values[a]! - level);
      const db = Math.abs(values[b]! - level);
      points.push([1, 2, 4].map(axis => axis === step ? da / (da + db) : Number(Boolean(a & axis))));
    }
  }
  return { points, triangles: points.length - 2 * islands };
}
