import { invertAffine } from 'vgpu/scene';
import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh/sah-bvh';

export interface InstancedBvhMesh {
  readonly meshId: number;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}
export interface InstancedBvhInstance {
  readonly instanceId: number;
  readonly meshId: number;
  readonly world?: ArrayLike<number>;
}
export interface InstancedBvhOptions {
  readonly meshes: readonly InstancedBvhMesh[];
  readonly instances: readonly InstancedBvhInstance[];
}
export interface InstancedBvhUpdate {
  readonly transforms: readonly { readonly instanceId: number; readonly world: ArrayLike<number> }[];
}

export function fail(message: string): never {
  throw new RangeError(`instanced-bvh: ${message}`);
}

// `map` skips holes and destructuring null throws a TypeError, so check every slot first.
function checkEntries(list: readonly unknown[], field: string) {
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!(i in list) || typeof entry !== 'object' || entry === null) fail(`${field}[${i}] must be an object`);
  }
}

function checkId(id: number, field: string) {
  if (!Number.isInteger(id) || id < 0 || id >= 0xffffffff) fail(`${field} must be an unsigned ID below 0xffffffff`);
}

// Knuth's TwoSum: s + e equals a + b exactly, for any order of magnitude.
function twoSum(a: number, b: number): [number, number] {
  const s = a + b;
  const bb = s - a;
  return [s, a - (s - bb) + (b - bb)];
}

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const recordWords = 24;
interface MeshRange {
  nodeBase: number;
  nodeCount: number;
  triangleBase: number;
  root: Float32Array;
}

// Always transform the original root, never a box from an earlier pose.
function pose(matrix: ArrayLike<number>, root: Float32Array) {
  if (matrix?.length !== 16 || matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) {
    fail('world must be an affine 4×4 matrix');
  }
  const m = new Float32Array(16);
  for (let i = 0; i < 16; i++) {
    if (!Number.isFinite(matrix[i])) fail('world must contain finite numbers');
    m[i] = matrix[i]!;
  }
  const inverse = new Float32Array(16);
  try {
    invertAffine(m, inverse);
  } catch {
    fail('world and its inverse must be finite and invertible in float32');
  }
  // A nonsingular input can round to a singular inverse in the GPU record.
  const [a, b, c, , d, e, f, , g, h, i] = inverse;
  const determinant = a! * (e! * i! - f! * h!) - d! * (b! * i! - c! * h!) + g! * (b! * f! - c! * e!);
  if (!determinant) fail('world inverse is singular in float32');
  // The GPU maps origins with the complete inverse x = B p + c, where B is the stored f32
  // linear part. Use c = -B t for exactly that B, so the implied forward map keeps the world
  // translation t. Each f32 × f32 product is exact in f64, but their f64 sum can cancel
  // (2^54 + 1 - 2^54 is 0), so TwoSum keeps every rounding error: the sum is exactly
  // s + r + f. It is split into a rounded high part (column 3 of the stored inverse) and
  // the low part that f32 dropped.
  // The shader reads the affine row's zero bits as an optimization barrier, so write +0 exactly.
  inverse[3] = inverse[7] = inverse[11] = 0;
  inverse[15] = 1;
  const low = new Float32Array(3);
  for (let row = 0; row < 3; row++) {
    const [s1, e1] = twoSum(inverse[row]! * m[12]!, inverse[4 + row]! * m[13]!);
    const [s2, e2] = twoSum(s1, inverse[8 + row]! * m[14]!);
    const [e, f] = twoSum(e1, e2);
    const [s, r] = twoSum(s2, e); // |r| ≤ ulp(s) / 2 and f is smaller still.
    const high = Math.fround(s);
    if (!Number.isFinite(high)) fail('world and its inverse must be finite and invertible in float32');
    // s - high is exact: high is s rounded to a coarser grid.
    inverse[12 + row] = -high;
    low[row] = -(s - high + r + f);
  }
  const box = new Float32Array(6);
  for (let i = 0; i < 3; i++) {
    let lo = m[12 + i]!;
    let hi = lo;
    for (let j = 0; j < 3; j++) {
      const a = m[4 * j + i]! * root[j]!;
      const b = m[4 * j + i]! * root[j + 4]!;
      lo += Math.min(a, b);
      hi += Math.max(a, b);
    }
    box[i] = lo;
    box[i + 3] = hi;
  }
  if (!box.every(Number.isFinite)) fail('world produces nonfinite bounds');
  return { inverse, box, low };
}

// One immutable, mesh-local preorder tree per mesh. Triangle IDs use the first
// padding word in the 48-byte triangle, so traversal needs no permutation binding.
function packMeshes(meshes: readonly InstancedBvhMesh[], limit: number) {
  const ranges = new Map<number, MeshRange>();
  let nodeCount = 0;
  let triangleCount = 0;
  const trees = meshes.map(({ meshId, positions, indices }) => {
    checkId(meshId, 'meshId');
    if (ranges.has(meshId)) fail(`duplicate meshId ${meshId}`);
    if (indices?.length * 16 > limit) fail('triangles exceed the device binding limit');
    let tree;
    try {
      tree = buildSahBvh(positions, indices);
    } catch (error) {
      fail(`meshId ${meshId}: ${String(error)}`);
    }
    const range = {
      nodeBase: nodeCount, nodeCount: tree.nodes.length / 8, triangleBase: triangleCount,
      root: new Float32Array(tree.nodes.buffer, 0, 8).slice(),
    };
    ranges.set(meshId, range);
    nodeCount += range.nodeCount;
    triangleCount += tree.order.length;
    if (nodeCount * 32 > limit || triangleCount * 48 > limit) fail('meshNodes or triangles exceed the device binding limit');
    return tree;
  });
  const meshNodes = new Uint32Array(8 * Math.max(1, nodeCount));
  const triangles = new Uint32Array(12 * Math.max(1, triangleCount));
  trees.forEach(({ nodes, order }, i) => {
    const mesh = meshes[i]!;
    const range = ranges.get(mesh.meshId)!;
    meshNodes.set(nodes, range.nodeBase * 8);
    const packed = new Uint32Array(packSahBvhTriangles(mesh.positions, mesh.indices).buffer);
    order.forEach((id, slot) => {
      const offset = 12 * (range.triangleBase + slot);
      triangles.set(packed.subarray(12 * id, 12 * id + 12), offset);
      triangles[offset + 3] = id;
    });
  });
  return { ranges, meshNodes, triangles };
}

export function buildInstancedBvh(options: InstancedBvhOptions, limit: number) {
  if (!Array.isArray(options?.meshes) || !Array.isArray(options.instances)) fail('expected meshes and instances arrays');
  checkEntries(options.meshes, 'meshes');
  checkEntries(options.instances, 'instances');
  const { ranges, meshNodes, triangles } = packMeshes(options.meshes, limit);
  const count = options.instances.length;
  if (Math.max(1, count) * recordWords * 4 > limit) fail('instances exceed the device binding limit');
  const instances = new Uint32Array(recordWords * Math.max(1, count));
  const matrices = new Float32Array(instances.buffer);
  const slots = new Map<number, number>();
  const leaves = options.instances.map(({ instanceId, meshId, world = identity }, slot) => {
    checkId(instanceId, 'instanceId');
    if (slots.has(instanceId)) fail(`duplicate instanceId ${instanceId}`);
    const mesh = ranges.get(meshId);
    if (!mesh) fail(`unknown meshId ${meshId}`);
    slots.set(instanceId, slot);
    const { inverse, box, low } = pose(world, mesh.root);
    matrices.set(inverse, recordWords * slot);
    matrices.set(low, recordWords * slot + 21);
    instances.set([instanceId, meshId, mesh.nodeBase, mesh.nodeCount, mesh.triangleBase], recordWords * slot + 16);
    return { slot, box, root: mesh.root };
  });

  // A balanced tree always has 2n - 1 nodes, so every rebuild fits the same table.
  const topNodes = new Uint32Array(8 * Math.max(1, 2 * count - 1));
  const values = new Float32Array(topNodes.buffer);
  // Top-down median split along the widest axis of each group. Each node takes its bounds
  // from its own group of boxes before splitting it. Ties keep input slot order, so the tree
  // depends only on the current boxes. Leaves reference record slots, so records never move.
  // In preorder the right child begins immediately after the left subtree; an interior node
  // stores the index just past its subtree as its escape.
  let next = 0;
  function build(items: typeof leaves) {
    const offset = next;
    next += 8;
    for (let i = 0; i < 3; i++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const { box } of items) {
        lo = Math.min(lo, box[i]!);
        hi = Math.max(hi, box[i + 3]!);
      }
      values[offset + i] = lo;
      values[offset + 4 + i] = hi;
    }
    if (items.length === 1) {
      topNodes[offset + 3] = items[0]!.slot;
      topNodes[offset + 7] = items[0]!.slot + 1;
      return;
    }
    const spans = [0, 1, 2].map((i) => values[offset + 4 + i]! - values[offset + i]!);
    const axis = spans.indexOf(Math.max(...spans));
    const center = (box: Float32Array) => box[axis]! + box[axis + 3]!;
    items.sort((a, b) => center(a.box) - center(b.box) || a.slot - b.slot);
    const mid = Math.floor(items.length / 2);
    build(items.slice(0, mid));
    build(items.slice(mid));
    topNodes[offset + 3] = next / 8;
    topNodes[offset + 7] = 0; // Interior nodes carry no pending leaf range.
  }
  function rebuild() {
    next = 0;
    build(leaves.slice());
  }
  if (count) rebuild();
  else topNodes[3] = 1; // Empty root with no pending records.
  function update(changes: InstancedBvhUpdate) {
    if (!Array.isArray(changes?.transforms)) fail('expected transforms array');
    const staged = new Map<number, ReturnType<typeof pose>>();
    for (const change of changes.transforms) {
      const slot = slots.get(change?.instanceId);
      if (slot === undefined) fail(`unknown instanceId ${change?.instanceId}`);
      if (staged.has(slot)) fail(`duplicate instanceId ${change.instanceId}`);
      staged.set(slot, pose(change.world, leaves[slot]!.root));
    }
    // Validate the whole batch before changing any table.
    if (!staged.size) return false;
    for (const [slot, { inverse, box, low }] of staged) {
      matrices.set(inverse, slot * recordWords);
      matrices.set(low, slot * recordWords + 21);
      leaves[slot]!.box = box;
    }
    rebuild();
    return true;
  }
  return { topNodes, instances, meshNodes, triangles, update };
}
