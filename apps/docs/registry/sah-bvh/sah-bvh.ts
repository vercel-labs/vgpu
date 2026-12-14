// A bin is a union of primitive boxes, never a clipped spatial cell.
class Bounds {
  lo = [Infinity, Infinity, Infinity];
  hi = [-Infinity, -Infinity, -Infinity];
  count = 0;

  include(box: Bounds) {
    for (let a = 0; a < 3; a++) {
      this.lo[a] = Math.min(this.lo[a]!, box.lo[a]!);
      this.hi[a] = Math.max(this.hi[a]!, box.hi[a]!);
    }
    this.count += box.count;
  }

  center(a: number) {
    return (this.lo[a]! + this.hi[a]!) / 2;
  }

  cost() {
    if (!this.count) return 0;
    const x = this.hi[0]! - this.lo[0]!;
    const y = this.hi[1]! - this.lo[1]!;
    const z = this.hi[2]! - this.lo[2]!;
    return this.count * (x * y + y * z + z * x);
  }
}

function validateMesh(positions: Float32Array, indices: Uint32Array) {
  if (!(positions instanceof Float32Array) || positions.length % 3 || !positions.every(Number.isFinite)) {
    throw new RangeError('positions: expected finite Float32Array xyz triples');
  }
  if (!(indices instanceof Uint32Array) || indices.length % 3 || !indices.every((i) => i < positions.length / 3)) {
    throw new RangeError('indices: expected Uint32Array triples within positions');
  }
}

/** One 48-byte SahBvhTriangle per original triangle; no BVH permutation here. */
export function packSahBvhTriangles(positions: Float32Array, indices: Uint32Array) {
  validateMesh(positions, indices);
  const packed = new Float32Array(indices.length * 4);
  indices.forEach((vertex, i) => {
    for (let axis = 0; axis < 3; axis++) packed[4 * i + axis] = positions[3 * vertex + axis]!;
  });
  return packed;
}

/** Build a preorder tree. Upload nodes as raw bytes, not converted numeric floats. */
export function buildSahBvh(positions: Float32Array, indices: Uint32Array, { bins = 16 }: { bins?: number } = {}) {
  if (!Number.isInteger(bins) || bins < 2 || bins > 64) throw new RangeError('bins: expected integer 2…64');
  validateMesh(positions, indices);
  const n = indices.length / 3;
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const nodes = new Uint32Array(8 * Math.max(1, 2 * n - 1));
  const values = new Float32Array(nodes.buffer);
  if (!n) {
    nodes[3] = 1; // Empty root: escape directly to the end.
    return { nodes, order };
  }
  const boxes = Array.from(order, (id) => {
    const box = new Bounds();
    box.count = 1;
    for (let k = 0; k < 3; k++) {
      const p = 3 * indices[3 * id + k]!;
      for (let a = 0; a < 3; a++) {
        box.lo[a] = Math.min(box.lo[a]!, positions[p + a]!);
        box.hi[a] = Math.max(box.hi[a]!, positions[p + a]!);
      }
    }
    return box;
  });
  let used = 0;
  const buckets = Array.from({ length: bins }, () => new Bounds());
  const suffix = new Float64Array(bins);
  const bucketOf = (id: number, axis: number, min: number, scale: number) =>
    Math.min(bins - 1, Math.floor((boxes[id]!.center(axis) - min) * scale));

  function visit(first: number, end: number, depth: number) {
    const offset = 8 * used++;
    const box = new Bounds();
    for (let i = first; i < end; i++) box.include(boxes[order[i]!]!);
    values.set(box.lo, offset);
    values.set(box.hi, offset + 4);
    nodes[offset + 3] = first;
    nodes[offset + 7] = end;
    if (end - first === 1 || depth === 48 || !box.cost()) return;

    // Multiply SAH by parent half-area and subtract traversal cost from the leaf budget.
    let budget = box.cost() * (1 - 1 / box.count);
    let split: { axis: number; min: number; scale: number; cut: number } | undefined;
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity;
      let max = -Infinity;
      for (let i = first; i < end; i++) {
        const c = boxes[order[i]!]!.center(axis);
        min = Math.min(min, c);
        max = Math.max(max, c);
      }
      if (min === max) continue;
      const scale = bins / (max - min);
      for (const bucket of buckets) {
        bucket.lo.fill(Infinity);
        bucket.hi.fill(-Infinity);
        bucket.count = 0;
      }
      for (let i = first; i < end; i++) {
        const id = order[i]!;
        buckets[bucketOf(id, axis, min, scale)]!.include(boxes[id]!);
      }
      const right = new Bounds();
      for (let j = bins - 1; j > 0; j--) {
        right.include(buckets[j]!);
        suffix[j] = right.cost();
      }
      const left = new Bounds();
      for (let cut = 1; cut < bins; cut++) {
        left.include(buckets[cut - 1]!);
        const cost = left.cost() + suffix[cut]!;
        if (cost < budget) {
          budget = cost;
          split = { axis, min, scale, cut };
        }
      }
    }
    if (!split) return;
    let mid = first;
    for (let i = first; i < end; i++) {
      const id = order[i]!;
      if (bucketOf(id, split.axis, split.min, split.scale) < split.cut) {
        order[i] = order[mid]!;
        order[mid++] = id;
      }
    }
    visit(first, mid, depth + 1);
    visit(mid, end, depth + 1);
    nodes[offset + 3] = used;
    nodes[offset + 7] = 0;
  }
  visit(0, n, 0);
  return { nodes: nodes.slice(0, used * 8), order };
}
