import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh/sah-bvh';
import { attachPoints } from './attach';
import { groupTriangles } from './groups';

export interface BakedSubsurfaceMesh {
  /** xyz per vertex. */
  positions: Float32Array;
  /** Three vertex numbers per triangle, counter-clockwise seen from outside. The mesh must be closed. */
  indices: Uint32Array;
  /**
   * A detailed mesh to light and draw instead: `positions` and `indices` are then a coarse, evenly spaced copy
   * of it that only the bake sees.
   */
  detail?: { positions: Float32Array; normals: Float32Array; indices: Uint32Array };
}

/**
 * The triangles around each vertex, four times their number plus which corner it is, laid end to end. Triangles
 * without an area have no direction to start a walk in, so they are left out. Vertices that share a place count
 * each other's triangles too, unless a sharp edge parts them: a seam in the texture coordinates must not show.
 */
function fansOf(positions: Float32Array, indices: Uint32Array) {
  const vertices = positions.length / 3;
  const triangles = indices.length / 3;
  const normals = new Float32Array(3 * triangles);
  for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [3 * indices[3 * t]!, 3 * indices[3 * t + 1]!, 3 * indices[3 * t + 2]!];
    const e = [0, 1, 2].map((k) => positions[b + k]! - positions[a + k]!);
    const f = [0, 1, 2].map((k) => positions[c + k]! - positions[a + k]!);
    const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
    const area = Math.hypot(...n);
    // Compared with the longest edge, so the test does not depend on the size of the model.
    const edge = Math.max(...e.map(Math.abs), ...f.map(Math.abs));
    if (area > 1e-6 * edge * edge) for (let k = 0; k < 3; k++) normals[3 * t + k] = n[k]! / area;
  }
  const flat = (t: number) => !normals[3 * t] && !normals[3 * t + 1] && !normals[3 * t + 2];

  // The first vertex at each place, and the triangles around every place in order.
  const places = new Map<string, number>();
  const first = new Uint32Array(vertices);
  for (let v = 0; v < vertices; v++) {
    const key = `${positions[3 * v]},${positions[3 * v + 1]},${positions[3 * v + 2]}`;
    if (!places.has(key)) places.set(key, v);
    first[v] = places.get(key)!;
  }
  const shared = places.size < vertices;
  const around: number[][] = Array.from({ length: vertices }, () => []);
  const facing = new Float32Array(3 * vertices);
  indices.forEach((v, i) => {
    const t = Math.floor(i / 3);
    if (flat(t)) return;
    around[first[v]!]!.push(4 * t + (i % 3));
    for (let k = 0; k < 3; k++) facing[3 * v + k]! += normals[3 * t + k]!;
  });

  const start = new Uint32Array(vertices + 1);
  const fans: number[] = [];
  for (let v = 0; v < vertices; v++) {
    const [x, y, z] = [facing[3 * v]!, facing[3 * v + 1]!, facing[3 * v + 2]!];
    const length = Math.hypot(x, y, z);
    if (length > 0)
      for (const entry of around[first[v]!]!) {
        const t = entry >> 2;
        const along = (x * normals[3 * t]! + y * normals[3 * t + 1]! + z * normals[3 * t + 2]!) / length;
        // Half a right angle: a cube's faces stay apart, a coarse sphere's join.
        if (!shared || along > Math.SQRT1_2 || indices[3 * t + (entry & 3)] === v) fans.push(entry);
      }
    start[v + 1] = fans.length;
  }
  return { start, fans: Uint32Array.from(fans) };
}

type Members = readonly (readonly [vertex: number, weight: number])[];
/** Lists of (vertex, weight) laid end to end, and where each one starts. */
function flatten(lists: Members[]) {
  const start = new Uint32Array(lists.length + 1);
  lists.forEach((list, i) => (start[i + 1] = start[i]! + list.length));
  const members = new Uint32Array(2 * start[lists.length]!);
  const reals = new Float32Array(members.buffer);
  let at = 0;
  for (const list of lists)
    for (const [vertex, weight] of list) {
      members[at++] = vertex;
      reals[at++] = weight;
    }
  return { start, members };
}

/** Which detailed vertices each coarse vertex averages. One with none of its own borrows a few from its neighbours. */
function averages(vertices: number, indices: Uint32Array, triangle: Uint32Array, weights: Float32Array) {
  const lists: [number, number][][] = Array.from({ length: vertices }, () => []);
  for (let i = 0; i < triangle.length; i++) {
    const [u, v] = [weights[2 * i]!, weights[2 * i + 1]!];
    [1 - u - v, u, v].forEach((w, k) => {
      if (w > 0.05) lists[indices[3 * triangle[i]! + k]!]!.push([i, w]);
    });
  }
  let missing = new Set(lists.flatMap((list, v) => (list.length ? [] : [v])));
  while (missing.size && missing.size < vertices) {
    const found = new Map<number, Map<number, number>>();
    for (let t = 0; t < indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const v = indices[t + k]!;
        if (!missing.has(v)) continue;
        for (const other of [indices[t + ((k + 1) % 3)]!, indices[t + ((k + 2) % 3)]!]) {
          if (missing.has(other)) continue;
          const own = found.get(v) ?? new Map<number, number>();
          for (const [i, w] of lists[other]!.slice(0, 2)) if (own.size < 8) own.set(i, w);
          found.set(v, own);
        }
      }
    if (!found.size) break;
    for (const [v, own] of found) lists[v] = [...own];
    missing = new Set([...missing].filter((v) => !found.has(v)));
  }
  return lists.map((list) => {
    const sum = list.reduce((s, [, w]) => s + w, 0);
    return list.map(([i, w]) => [i, w / sum] as const);
  });
}

function treeOf(positions: Float32Array, indices: Uint32Array) {
  const { nodes, order } = buildSahBvh(positions, indices);
  return { nodes, order, triangles: packSahBvhTriangles(positions, indices) };
}

export function check(ok: boolean, field: string): asserts ok {
  if (!ok) throw new RangeError(`baked-subsurface: invalid ${field}`);
}
function checkMesh({ positions, indices }: { positions: Float32Array; indices: Uint32Array }, field: string) {
  check(positions instanceof Float32Array && positions.length > 0 && positions.length % 3 === 0, `${field}positions`);
  const vertices = positions.length / 3;
  check(
    indices instanceof Uint32Array &&
      indices.length > 0 &&
      indices.length % 3 === 0 &&
      indices.every((i) => i < vertices),
    `${field}indices`
  );
}

/**
 * All that a bake needs to know about a mesh, whatever it is made of. It is the slow part that runs on the CPU:
 * seconds for a large mesh. The result is plain arrays, so a worker can make it and hand it over:
 * `postMessage(prepared, { transfer: buffersOf(prepared) })`.
 */
export function prepareBakedSubsurface({ positions, indices, detail }: BakedSubsurfaceMesh) {
  checkMesh({ positions, indices }, '');
  if (detail) {
    checkMesh(detail, 'detail.');
    check(
      detail.normals instanceof Float32Array && detail.normals.length === detail.positions.length,
      'detail.normals'
    );
  }
  const vertices = positions.length / 3;
  const count = indices.length / 3;
  const tree = treeOf(positions, indices);
  let area = 0;
  for (let t = 0; t < count; t++) {
    const at = (k: number, a: number) => tree.triangles[12 * t + 4 * k + a]!;
    const e = [0, 1, 2].map((a) => at(1, a) - at(0, a));
    const f = [0, 1, 2].map((a) => at(2, a) - at(0, a));
    area += Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!) / 2;
  }
  const spacing = Math.sqrt(area / vertices);
  // Four sizes of patch, each about eight times the last, to stand for light that comes from farther away. The
  // fifth are the at most six sides of the mesh: whatever has to merge ends there.
  const levels = groupTriangles(
    positions,
    indices,
    [Infinity, 4096, 512, 64, 8].map((n) => n * spacing * spacing)
  ).reverse();
  const faces = new Uint32Array(count * 8);
  for (let t = 0; t < count; t++) faces.set(indices.subarray(3 * t, 3 * t + 3), 8 * t);
  const columns = levels.reduce((sum, { groups }) => sum + groups, vertices);
  // Of each column: its middle, its width and the column of the patch around it.
  const places = new Float32Array(8 * columns);
  const around = new Uint32Array(places.buffer);
  for (let v = 0; v < vertices; v++) places.set([...positions.subarray(3 * v, 3 * v + 3), spacing], 8 * v);
  const patches: { first: number; count: number }[] = [];
  const lists: Members[] = [];
  let next = vertices;
  let inner = 0;
  levels.forEach(({ groupOf, groups, areas, members }, level) => {
    for (let t = 0; t < count; t++) faces[8 * t + 3 + level] = next + groupOf[t]!;
    members.forEach((list, g) => {
      // Members of the larger patches are the patches just before them in the table.
      const own = list.map(([member, weight]) => [inner + member, weight] as const);
      lists.push(own);
      const at = 8 * (next + g);
      for (const [c, w] of own) {
        for (let a = 0; a < 3; a++) places[at + a]! += w * places[8 * c + a]!;
        // A vertex on a border belongs to the first patch that has it.
        around[8 * c + 4] ||= next + g;
      }
      places[at + 3] = Math.sqrt(areas[g]!);
    });
    patches.push({ first: next - vertices, count: groups });
    inner = next;
    next += groups;
  });
  const fans = fansOf(positions, indices);
  check(fans.fans.length > 0, 'positions (no triangle has an area)');
  return {
    vertices,
    /** Mean distance between vertices. */
    spacing,
    tree,
    faces,
    fans,
    /** Vertices and patches: everything a link can end at. */
    columns,
    places,
    patches,
    members: flatten(lists),
    detail: detail && prepareDetail(detail, positions, indices, 1.5 * spacing),
  };
}
export type PreparedSubsurface = ReturnType<typeof prepareBakedSubsurface>;

function prepareDetail(
  { positions, normals, indices }: NonNullable<BakedSubsurfaceMesh['detail']>,
  coarsePositions: Float32Array,
  coarseIndices: Uint32Array,
  cell: number
) {
  const vertices = positions.length / 3;
  const { triangle, weights } = attachPoints(positions, normals, coarsePositions, coarseIndices, cell);
  const anchors = new Uint32Array(2 * vertices);
  const unorm = (x: number) => Math.round(65535 * Math.min(1, Math.max(0, x)));
  for (let i = 0; i < vertices; i++) {
    anchors[2 * i] = triangle[i]!;
    anchors[2 * i + 1] = (unorm(weights[2 * i]!) | (unorm(weights[2 * i + 1]!) << 16)) >>> 0;
  }
  return {
    vertices,
    tree: treeOf(positions, indices),
    fans: fansOf(positions, indices),
    /** The coarse triangle each vertex lies on, and where on it. */
    anchors,
    /** The vertices each coarse one averages. */
    members: flatten(averages(coarsePositions.length / 3, coarseIndices, triangle, weights)),
  };
}

/** The memory behind a prepared mesh, to hand it to another thread without a copy. */
export function buffersOf({ tree, faces, places, fans, members, detail }: PreparedSubsurface): ArrayBuffer[] {
  const all = [
    tree,
    fans,
    members,
    { faces, places },
    ...(detail ? [detail.tree, detail.fans, detail.members, { anchors: detail.anchors }] : []),
  ];
  return all.flatMap((part) => Object.values(part).map((array) => array.buffer as ArrayBuffer));
}
