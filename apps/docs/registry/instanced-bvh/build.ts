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
  return { inverse, box, translation: m.subarray(12, 15) };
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
    const { inverse, box, translation } = pose(world, mesh.root);
    matrices.set(inverse, recordWords * slot);
    matrices.set(translation, recordWords * slot + 21);
    instances.set([instanceId, meshId, mesh.nodeBase, mesh.nodeCount, mesh.triangleBase], recordWords * slot + 16);
    return { slot, box, root: mesh.root };
  });

  const topNodes = new Uint32Array(8 * Math.max(1, 2 * count - 1));
  const values = new Float32Array(topNodes.buffer);
  // Median split along the widest axis. Sorting references leaves record slots stable.
  let next = 0;
  function build(items: typeof leaves) {
    const offset = next;
    next += 8;
    if (items.length === 1) {
      topNodes[offset + 3] = items[0]!.slot;
      topNodes[offset + 7] = items[0]!.slot + 1;
    } else if (items.length) {
      const spans = [0, 1, 2].map((axis) => {
        let lo = Infinity;
        let hi = -Infinity;
        for (const { box } of items) {
          lo = Math.min(lo, box[axis]!);
          hi = Math.max(hi, box[axis + 3]!);
        }
        return hi - lo;
      });
      const axis = spans.indexOf(Math.max(...spans));
      const center = (box: Float32Array) => box[axis]! + box[axis + 3]!;
      items.sort((a, b) => center(a.box) - center(b.box));
      const mid = Math.floor(items.length / 2);
      build(items.slice(0, mid));
      build(items.slice(mid));
      topNodes[offset + 3] = next / 8;
    } else {
      topNodes[3] = 1; // Empty root with no pending records.
    }
  }
  build(leaves.slice());

  // In preorder the right child begins immediately after the left subtree.
  function refit(offset: number): number {
    if (topNodes[offset + 7]) {
      const { box } = leaves[topNodes[offset + 3]!]!;
      values.set(box.subarray(0, 3), offset);
      values.set(box.subarray(3), offset + 4);
      return offset + 8;
    }
    const left = offset + 8;
    const right = refit(left);
    const end = refit(right);
    for (let i = 0; i < 3; i++) {
      values[offset + i] = Math.min(values[left + i]!, values[right + i]!);
      values[offset + 4 + i] = Math.max(values[left + 4 + i]!, values[right + 4 + i]!);
    }
    return end;
  }
  if (count) refit(0);
  function update(changes: InstancedBvhUpdate) {
    if (!Array.isArray(changes?.transforms)) fail('expected transforms array');
    const staged = new Map<number, ReturnType<typeof pose>>();
    for (const change of changes.transforms) {
      const slot = slots.get(change?.instanceId);
      if (slot === undefined) fail(`unknown instanceId ${change?.instanceId}`);
      if (staged.has(slot)) fail(`duplicate instanceId ${change.instanceId}`);
      staged.set(slot, pose(change.world, leaves[slot]!.root));
    }
    if (!staged.size) return false;
    for (const [slot, { inverse, box, translation }] of staged) {
      matrices.set(inverse, slot * recordWords);
      matrices.set(translation, slot * recordWords + 21);
      leaves[slot]!.box = box;
    }
    refit(0);
    return true;
  }
  return { topNodes, instances, meshNodes, triangles, update };
}
