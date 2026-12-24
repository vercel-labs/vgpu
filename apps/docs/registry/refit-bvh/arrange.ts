// No imports, so a worker can load this file alone.

/** An empty slot. */
export const REFIT_BVH_GAP = 0xffffffff;
const BINS = 16;

/** The shape of the tree for a number of items: at least twice as many slots, so splits have room. */
export function refitBvhShape(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 2 ** 20) throw new RangeError('refit-bvh: count must be an integer from 1 to 1048576');
  const slots = 2 ** Math.max(2, Math.ceil(Math.log2(2 * count))), levels: { first: number; count: number }[] = [];
  for (let n = slots / 4; ; n /= 4) {
    levels.unshift({ first: 0, count: n });
    if (n <= 2) break;
  }
  let nodes = 0;
  for (const level of levels) { level.first = nodes; nodes += level.count; }
  return { slots, nodes, levels, top: levels[0]!.count };
}

/**
 * Decide which item sits in which slot. Returns an item per slot, or REFIT_BVH_GAP.
 *
 * `boxes` has eight numbers per item: min x, y, z and one unused, then max x, y, z and one unused.
 *
 * It splits the items top down where the surface area heuristic is lowest, A_left N_left + A_right
 * N_right over 16 bins an axis, as in Wald, "On fast Construction of SAH-based Bounding Volume
 * Hierarchies", 2007. Because the tree's shape is fixed, a split also has to fit: neither side may
 * hold more items than the slots under it. The spare slots are what leaves that a choice.
 */
export function arrangeRefitBvh(boxes: Float32Array, slots = refitBvhShape(Math.max(1, Math.ceil(boxes.length / 8))).slots): Uint32Array<ArrayBuffer> {
  const count = boxes.length / 8;
  if (!Number.isInteger(count) || count > slots || !(slots >= 4) || slots !== 2 ** Math.round(Math.log2(slots))) throw new RangeError('refit-bvh: expected eight numbers per item and a power of two of slots that holds them');
  const out = new Uint32Array(slots).fill(REFIT_BVH_GAP), ids = new Uint32Array(count), spare = new Uint32Array(count);
  const mid = new Float32Array(3 * count), low = new Float32Array(3 * count), high = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    ids[i] = i;
    for (let k = 0; k < 3; k++) {
      const a = boxes[8 * i + k]!, b = boxes[8 * i + 4 + k]!;
      if (!Number.isFinite(a + b)) throw new RangeError(`refit-bvh: the box of item ${i} is not finite`);
      // An absent item, min > max, still needs a place for when it returns.
      low[3 * i + k] = Math.min(a, b);
      high[3 * i + k] = Math.max(a, b);
      mid[3 * i + k] = (a + b) / 2;
    }
  }
  const n = new Uint32Array(BINS), lo = new Float32Array(3 * BINS), hi = new Float32Array(3 * BINS), right = new Float64Array(BINS), box = new Float64Array(6);
  const clear = () => { box.fill(Infinity, 0, 3); box.fill(-Infinity, 3); };
  const grow = (bin: number) => {
    for (let k = 0; k < 3; k++) {
      if (lo[3 * bin + k]! < box[k]!) box[k] = lo[3 * bin + k]!;
      if (hi[3 * bin + k]! > box[3 + k]!) box[3 + k] = hi[3 * bin + k]!;
    }
  };
  const area = () => {
    const x = box[3]! - box[0]!, y = box[4]! - box[1]!, z = box[5]! - box[2]!;
    return x * y + y * z + z * x;
  };
  const range = (from: number, to: number, k: number) => {
    let least = Infinity, most = -Infinity;
    for (let i = from; i < to; i++) {
      const m = mid[3 * ids[i]! + k]!;
      if (m < least) least = m;
      if (m > most) most = m;
    }
    return [least, most] as const;
  };

  /** Put ids[from, to) into the slots from `at` to `at + room`. */
  function place(from: number, to: number, at: number, room: number) {
    const size = to - from;
    if (room <= 4 || size === 0) {
      for (let i = 0; i < size; i++) out[at + i] = ids[from + i]!;
      return;
    }
    const half = room / 2;
    let best = Infinity, axis = -1, cut = 0, base = 0, scale = 0;
    for (let k = 0; k < 3; k++) {
      const [least, most] = range(from, to, k), s = (BINS * 0.9999) / (most - least);
      if (!(most > least) || !Number.isFinite(s)) continue;
      n.fill(0);
      lo.fill(Infinity);
      hi.fill(-Infinity);
      for (let i = from; i < to; i++) {
        const b = 3 * ids[i]!, bin = ((mid[b + k]! - least) * s) | 0, o = 3 * bin;
        n[bin]!++;
        for (let c = 0; c < 3; c++) {
          if (low[b + c]! < lo[o + c]!) lo[o + c] = low[b + c]!;
          if (high[b + c]! > hi[o + c]!) hi[o + c] = high[b + c]!;
        }
      }
      clear();
      for (let bin = BINS - 1, total = 0; bin > 0; bin--) {
        total += n[bin]!;
        if (n[bin]) grow(bin);
        right[bin] = total && total <= half ? area() * total : Infinity;
      }
      clear();
      for (let bin = 0, total = 0; bin < BINS - 1; bin++) {
        total += n[bin]!;
        if (n[bin]) grow(bin);
        if (!total || total > half) continue;
        const cost = area() * total + right[bin + 1]!;
        if (cost < best) { best = cost; axis = k; cut = bin + 1; base = least; scale = s; }
      }
    }
    let split = from;
    if (axis >= 0) {
      let others = 0;
      for (let i = from; i < to; i++) {
        const b = ids[i]!;
        if ((((mid[3 * b + axis]! - base) * scale) | 0) < cut) ids[split++] = b;
        else spare[others++] = b;
      }
      ids.set(spare.subarray(0, others), split);
    } else {
      // No cut fits: halve them along the longest side.
      const spans = [0, 1, 2].map((k) => { const [least, most] = range(from, to, k); return most - least; });
      const k = spans.indexOf(Math.max(...spans));
      ids.subarray(from, to).sort((a, b) => mid[3 * a + k]! - mid[3 * b + k]!);
      split = from + (size >> 1);
    }
    place(from, split, at, half);
    place(split, to, at + half, half);
  }
  place(0, count, 0, slots);
  return out;
}
