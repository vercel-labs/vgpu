// Lorensen & Cline §4, Fig. 3. Instead of transcribing triangulations, reconstruct
// their contours on the six faces. Corner bits are x + 2y + 4z. Each face runs
// counterclockwise from outside; entering then leaving the solid gives a directed
// contour segment. On alternating faces wrap each occupied corner separately.
const faces = [
  [0, 2, 3, 1], [4, 5, 7, 6],
  [0, 1, 5, 4], [2, 6, 7, 3],
  [0, 4, 6, 2], [1, 3, 7, 5],
];

// Pack endpoints in two triples of bits, always walking the positive axis so
// cells sharing an edge evaluate exactly the same interpolation.
function edge(a: number, b: number) {
  return Math.min(a, b) | (Math.max(a, b) << 3);
}

function triangulate(mask: number) {
  const inside = (i: number) => Boolean(mask & (1 << i));
  const next = new Map<number, number>();
  for (const face of faces) {
    for (let i = 0; i < 4; i++) {
      const a = face[i]!;
      const b = face[(i + 1) % 4]!;
      if (inside(a) || !inside(b)) continue;
      let j = i + 1;
      while (inside(face[(j + 1) % 4]!)) j++;
      next.set(edge(a, b), edge(face[j % 4]!, face[(j + 1) % 4]!));
    }
  }
  const triangles: number[] = [];
  for (const start of next.keys()) {
    let current = next.get(start)!;
    next.delete(start);
    while (current !== start) {
      const end = next.get(current)!;
      next.delete(current);
      if (end !== start) triangles.push(start, current, end);
      current = end;
    }
  }
  return triangles;
}

/** 13 u32 per case: vertex count followed by up to four triples of crossed edges. */
export function marchingCubesCases() {
  const table = new Uint32Array(256 * 13);
  for (let mask = 0; mask < 128; mask++) {
    // Complement symmetry: separate the less numerous side; for a tie choose
    // the one without corner 7. Reversing the surface reverses its winding.
    const invert = mask.toString(2).split('1').length - 1 > 4;
    const sparse = invert ? 255 - mask : mask;
    const row = triangulate(sparse);
    if (row.length > 12) throw new Error(`Marching cubes case ${mask} exceeds four triangles`);
    table.set([row.length, ...row], sparse * 13);
    table.set([row.length, ...row.reverse()], (255 - sparse) * 13);
  }
  return table;
}
