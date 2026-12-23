import type { LightTree } from './light-tree';

/** Written from the contract: power over distance squared, times the best cosine any point of the box's sphere can have. */
export function importance(low: number[], high: number[], power: number, p: number[], n: number[]) {
  const centre = low.map((v, k) => (v + high[k]!) / 2);
  const radius = Math.hypot(...low.map((v, k) => (high[k]! - v) / 2));
  const to = centre.map((v, k) => v - p[k]!);
  const distance = Math.hypot(...to);
  if (distance <= radius) return power / Math.max(radius * radius, 1e-12);
  const angle = Math.acos(Math.min(1, Math.max(-1, to.reduce((s, v, k) => s + v * n[k]!, 0) / distance)));
  const best = Math.cos(Math.max(0, angle - Math.asin(radius / distance)));
  return (power * Math.max(0, best)) / distance ** 2;
}

/** The chance of each light, by visiting the whole tree. */
export function chances({ nodes, paths }: LightTree, p: number[], n: number[]) {
  const floats = new Float32Array(nodes),
    words = new Uint32Array(nodes);
  const out = new Array<number>(paths.length).fill(0);
  const value = (i: number) =>
    importance([...floats.subarray(8 * i, 8 * i + 3)], [...floats.subarray(8 * i + 4, 8 * i + 7)], floats[8 * i + 3]!, p, n);
  function visit(i: number, chance: number) {
    const link = words[8 * i + 7]!;
    if (link & 0x80000000) {
      out[link & 0x7fffffff] = chance;
      return;
    }
    const a = value(i + 1),
      b = value(link);
    if (a + b <= 0) return;
    visit(i + 1, (chance * a) / (a + b));
    visit(link, (chance * b) / (a + b));
  }
  visit(0, 1);
  return out;
}
