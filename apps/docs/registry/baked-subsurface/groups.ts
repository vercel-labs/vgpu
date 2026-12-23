export interface TriangleGroups {
  /** The group of each triangle. */
  groupOf: Uint32Array;
  groups: number;
  areas: Float64Array;
  /**
   * What each group averages and by which share of its area: vertices for the smallest patches, groups of the next
   * smaller patches for the others.
   */
  members: (readonly [member: number, weight: number])[][];
}

/**
 * Triangles gathered into compact patches that face one way, so light on one side never leaks to the other: one
 * set of patches for each of `areas`, largest first. Smaller patches lie inside the larger ones.
 */
export function groupTriangles(positions: Float32Array, indices: Uint32Array, areas: readonly number[]) {
  const count = indices.length / 3;
  const centre = new Float32Array(indices.length);
  const size = new Float32Array(count);
  const sides: number[][] = [[], [], [], [], [], []];
  for (let t = 0; t < count; t++) {
    const p = [0, 1, 2].map((k) => 3 * indices[3 * t + k]!);
    const at = (k: number, a: number) => positions[p[k]! + a]!;
    const e = [0, 1, 2].map((a) => at(1, a) - at(0, a));
    const f = [0, 1, 2].map((a) => at(2, a) - at(0, a));
    const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
    size[t] = Math.hypot(...n) / 2;
    for (let a = 0; a < 3; a++) centre[3 * t + a] = (at(0, a) + at(1, a) + at(2, a)) / 3;
    const m = n.map(Math.abs);
    const axis = m[0]! >= m[1]! && m[0]! >= m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2;
    sides[2 * axis + (n[axis]! < 0 ? 1 : 0)]!.push(t);
  }
  const levels = areas.map(() => ({ groupOf: new Uint32Array(count), groups: 0 }));
  // Halve until the triangles fit the next area, note the group there, and go on to the area after it.
  function split(ids: number[], level: number) {
    if (!ids.length) return;
    let total = 0;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const t of ids) {
      total += size[t]!;
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a]!, centre[3 * t + a]!);
        hi[a] = Math.max(hi[a]!, centre[3 * t + a]!);
      }
    }
    const extent = hi.map((h, a) => h - lo[a]!);
    const longest = Math.max(...extent);
    // A group also stops growing across a gap: two fingers of one hand are two groups.
    while (
      level < areas.length &&
      (ids.length === 1 || (total <= areas[level]! && longest * longest <= 4 * areas[level]!))
    ) {
      const { groupOf } = levels[level]!;
      for (const t of ids) groupOf[t] = levels[level]!.groups;
      levels[level]!.groups++;
      level++;
    }
    if (level === areas.length) return;
    const axis = extent.indexOf(longest);
    ids.sort((a, b) => centre[3 * a + axis]! - centre[3 * b + axis]!);
    let half = 0;
    let cut = 0;
    while (cut < ids.length - 1 && (cut === 0 || half < total / 2)) half += size[ids[cut++]!]!;
    split(ids.slice(0, cut), level);
    split(ids.slice(cut), level);
  }
  for (const side of sides) split(side, 0);
  const whole = levels.map(({ groupOf, groups }) => {
    const sums = new Float64Array(groups);
    for (let t = 0; t < count; t++) sums[groupOf[t]!]! += size[t]!;
    return sums;
  });
  const smallest = levels.length - 1;
  return levels.map(({ groupOf, groups }, level): TriangleGroups => {
    const shares = Array.from({ length: groups }, () => new Map<number, number>());
    if (level === smallest) {
      for (let t = 0; t < count; t++) {
        const share = shares[groupOf[t]!]!;
        for (let k = 0; k < 3; k++) {
          const v = indices[3 * t + k]!;
          share.set(v, (share.get(v) ?? 0) + size[t]! / 3);
        }
      }
    } else {
      const inner = levels[level + 1]!.groupOf;
      for (let t = 0; t < count; t++) shares[groupOf[t]!]!.set(inner[t]!, whole[level + 1]![inner[t]!]!);
    }
    const members = shares.map((share, g) => {
      const area = whole[level]![g]!;
      return [...share].map(([member, a]) => [member, area ? a / area : 1 / share.size] as const);
    });
    return { groupOf, groups, areas: whole[level]!, members };
  });
}
