/** Direct lattice implementation: map mixed cubes by coordinate, then visit sample edges. */
export function surfaceNetsCpu(mask: Uint32Array, size: readonly [number, number, number], iterations = 4) {
  const [w, h, d] = size;
  const inside = (x: number, y: number, z: number) => !!mask[x + w * (y + h * z)];
  const ids = new Map<string, number>();
  const cells: number[][] = [];
  for (let z = 0; z < d - 1; z++)
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const labels = new Set<boolean>();
        for (const i of [x, x + 1]) for (const j of [y, y + 1]) for (const k of [z, z + 1]) labels.add(inside(i, j, k));
        if (labels.size === 2) {
          ids.set(`${x},${y},${z}`, cells.length);
          cells.push([x, y, z]);
        }
      }
  const points = cells.map((c) => c.map((v) => v + 0.5));
  const links = cells.map((c) => {
    const neighbors: number[] = [];
    for (const axis of [0, 1, 2])
      for (const sign of [-1, 1]) {
        const p = [...c];
        p[axis] = p[axis]! + sign;
        const id = ids.get(String(p));
        if (id !== undefined) neighbors.push(id);
      }
    return neighbors;
  });
  for (let step = 0; step < iterations * 2; step++) {
    cells.forEach((c, i) => {
      const adjacent = links[i]!;
      if (!adjacent.length || c.reduce((a, b) => a + b) % 2 !== step % 2) return;
      points[i] = c.map((low, axis) => {
        const mean = adjacent.reduce((sum, j) => sum + points[j]![axis]!, 0) / adjacent.length;
        return Math.max(low, Math.min(low + 1, mean));
      });
    });
  }
  const indices: number[] = [];
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const start = inside(x, y, z);
        function edge(end: boolean, a: number[], b: number[], c: number[]) {
          if (start === end) return;
          const ring = [[x, y, z], a, b, c].map((p) => ids.get(String(p)));
          if (ring.some((i) => i === undefined)) return;
          const [p, q, r, s] = ring as number[];
          indices.push(...(start ? [p!, q!, r!, p!, r!, s!] : [p!, s!, r!, p!, r!, q!]));
        }
        if (x + 1 < w) edge(inside(x + 1, y, z), [x, y - 1, z], [x, y - 1, z - 1], [x, y, z - 1]);
        if (y + 1 < h) edge(inside(x, y + 1, z), [x, y, z - 1], [x - 1, y, z - 1], [x - 1, y, z]);
        if (z + 1 < d) edge(inside(x, y, z + 1), [x - 1, y, z], [x - 1, y - 1, z], [x, y - 1, z]);
      }
  return { positions: points.flatMap((p) => [...p, 1]), indices };
}
