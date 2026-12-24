export interface TreeLight {
  low: ArrayLike<number>;
  high: ArrayLike<number>;
  /** Emitted radiance times area, or watts: any measure of strength the lights share. */
  power: number;
}
export interface LightTree {
  /** Eight 32-bit words per node: low.xyz, power, high.xyz, link. The root comes first. */
  nodes: ArrayBuffer;
  /** For each input light, the turns from the root to its leaf, lowest bit first. */
  paths: Uint32Array<ArrayBuffer>;
}
const LEAF = 0x80000000;
const bins = 12;

/** Group nearby lights into a binary tree of boxes. Rebuild it when lights move: 1,000 take about 1.5 ms. */
export function buildLightTree(lights: readonly TreeLight[]): LightTree {
  const count = lights.length;
  if (count < 1 || count > 0x7fffffff) throw new RangeError('light-tree: needs at least one light');
  const box = new Float64Array(count * 6);
  const power = new Float64Array(count);
  lights.forEach(({ low, high, power: value }, i) => {
    if (!(value >= 0 && Number.isFinite(value))) throw new RangeError(`light-tree: invalid power of light ${i}`);
    power[i] = value;
    for (let k = 0; k < 3; k++) {
      if (!(low[k]! <= high[k]!) || !Number.isFinite(low[k]! + high[k]!))
        throw new RangeError(`light-tree: invalid box of light ${i}`);
      box[6 * i + k] = low[k]!;
      box[6 * i + 3 + k] = high[k]!;
    }
  });
  const nodes = new ArrayBuffer((2 * count - 1) * 32);
  const floats = new Float32Array(nodes);
  const words = new Uint32Array(nodes);
  const paths = new Uint32Array(count);
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  let used = 0;

  const centres = new Float64Array(count * 3);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) centres[3 * i + k] = 0.5 * (box[6 * i + k]! + box[6 * i + 3 + k]!);

  // Seven numbers per group of lights: low.xyz, high.xyz, power. An eighth counts them.
  const cells = new Float64Array(8 * bins),
    after = new Float64Array(8 * bins),
    sum = new Float64Array(8);
  function clear(b: Float64Array, at: number) {
    for (let k = 0; k < 3; k++) {
      b[at + k] = Infinity;
      b[at + 3 + k] = -Infinity;
    }
    b[at + 6] = b[at + 7] = 0;
  }
  function merge(into: Float64Array, at: number, from: Float64Array, source: number) {
    for (let k = 0; k < 3; k++) {
      if (from[source + k]! < into[at + k]!) into[at + k] = from[source + k]!;
      if (from[source + 3 + k]! > into[at + 3 + k]!) into[at + 3 + k] = from[source + 3 + k]!;
    }
    into[at + 6] = into[at + 6]! + from[source + 6]!;
    into[at + 7] = into[at + 7]! + from[source + 7]!;
  }
  function insert(into: Float64Array, at: number, light: number) {
    for (let k = 0; k < 3; k++) {
      if (box[6 * light + k]! < into[at + k]!) into[at + k] = box[6 * light + k]!;
      if (box[6 * light + 3 + k]! > into[at + 3 + k]!) into[at + 3 + k] = box[6 * light + 3 + k]!;
    }
    into[at + 6] = into[at + 6]! + power[light]!;
    into[at + 7] = into[at + 7]! + 1;
  }
  /** Power times the squared diagonal: strong lights should end up in small boxes. */
  const cost = (b: Float64Array, at: number) =>
    b[at + 6]! * ((b[at + 3]! - b[at]!) ** 2 + (b[at + 4]! - b[at + 1]!) ** 2 + (b[at + 5]! - b[at + 2]!) ** 2);

  function build(start: number, end: number, depth: number, path: number) {
    const index = used++;
    clear(sum, 0);
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let j = start; j < end; j++) {
      const i = order[j]!;
      insert(sum, 0, i);
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k]!, centres[3 * i + k]!);
        high[k] = Math.max(high[k]!, centres[3 * i + k]!);
      }
    }
    // Rounding to 32 bits must not leave a light outside its box.
    for (let k = 0; k < 3; k++) {
      const grow = Math.max(Math.abs(sum[k]!), Math.abs(sum[3 + k]!)) * 2 ** -22;
      floats[8 * index + k] = sum[k]! - grow;
      floats[8 * index + 4 + k] = sum[3 + k]! + grow;
    }
    floats[8 * index + 3] = sum[6]!;
    if (end - start === 1) {
      const light = order[start]!;
      words[8 * index + 7] = (LEAF | light) >>> 0;
      paths[light] = path;
      return;
    }
    let best = Infinity,
      axis = -1,
      cut = 0;
    // A path holds 32 turns. Halve the list once a lopsided tree has used up most of them.
    if (depth < 30 - Math.ceil(Math.log2(end - start)))
      for (let k = 0; k < 3; k++) {
        const size = high[k]! - low[k]!;
        if (!(size > 0)) continue;
        for (let c = 0; c < bins; c++) clear(cells, 8 * c);
        for (let j = start; j < end; j++) {
          const i = order[j]!;
          insert(cells, 8 * Math.min(bins - 1, Math.floor((bins * (centres[3 * i + k]! - low[k]!)) / size)), i);
        }
        clear(sum, 0);
        for (let c = bins - 1; c > 0; c--) {
          merge(sum, 0, cells, 8 * c);
          after.set(sum, 8 * c);
        }
        clear(sum, 0);
        for (let c = 1; c < bins; c++) {
          merge(sum, 0, cells, 8 * (c - 1));
          if (!sum[7] || !after[8 * c + 7]) continue;
          const value = cost(sum, 0) + cost(after, 8 * c);
          if (value < best) {
            best = value;
            axis = k;
            cut = low[k]! + (size * c) / bins;
          }
        }
      }
    let middle = start;
    if (axis >= 0) {
      for (let j = start; j < end; j++) {
        const i = order[j]!;
        if (centres[3 * i + axis]! >= cut) continue;
        order[j] = order[middle]!;
        order[middle++] = i;
      }
    }
    if (middle === start || middle === end) {
      const wide = [0, 1, 2].sort((a, b) => high[b]! - low[b]! - (high[a]! - low[a]!))[0]!;
      order.subarray(start, end).sort((a, b) => centres[3 * a + wide]! - centres[3 * b + wide]! || a - b);
      middle = (start + end) >> 1;
    }
    build(start, middle, depth + 1, path);
    words[8 * index + 7] = used;
    build(middle, end, depth + 1, (path | (1 << depth)) >>> 0);
  }
  build(0, count, 0, 0);
  return { nodes, paths };
}
