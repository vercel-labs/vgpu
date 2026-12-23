import model from './stag.model.json';

const SIDES = 7;
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Wrap bark around the branch paths that `demo/model.py` stored: a ring of seven at every point, closed at both ends. */
export function stagModel() {
  const path = new Int16Array(bytes(model.path).buffer), sky = bytes(model.sky);
  const positions: number[] = [], looks: number[] = [], indices: number[] = [];
  let first = 0;
  model.counts.forEach((count, stick) => {
    const at = (i: number) => [0, 1, 2].map((a) => path[4 * (first + i) + a]! / 1e4) as [number, number, number];
    const tone = ((stick * 0.6180339887) % 1);
    let ref = [0.31, 0.21, 0.93];
    const base = positions.length / 3;
    for (let ring = -1; ring <= count; ring++) {
      const i = Math.min(count - 1, Math.max(0, ring)), end = ring < 0 || ring === count;
      const p = at(i), a = at(Math.max(i - 1, 0)), b = at(Math.min(i + 1, count - 1));
      const t = b.map((v, k) => v - a[k]!), l = Math.hypot(...t) || 1, u = t.map((v) => v / l);
      // Carry the frame along so the bark never twists.
      const d = ref.reduce((s, v, k) => s + v * u[k]!, 0);
      ref = ref.map((v, k) => v - d * u[k]!);
      const r = Math.hypot(...ref) || 1;
      ref = ref.map((v) => v / r);
      const other = [u[1]! * ref[2]! - u[2]! * ref[1]!, u[2]! * ref[0]! - u[0]! * ref[2]!, u[0]! * ref[1]! - u[1]! * ref[0]!];
      const radius = path[4 * (first + i) + 3]! / 1e4;
      for (let k = 0; k < SIDES; k++) {
        const w = (k / SIDES) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w);
        const knotty = radius * (end ? 0.15 : 1 + 0.13 * Math.sin(2 * w + stick) * Math.sin(1.7 * i + stick * 2.1) + 0.08 * Math.sin(3 * w + 2.3 * i));
        const n = [0, 1, 2].map((a) => ref[a]! * c + other[a]! * s);
        positions.push(...n.map((v, a) => p[a]! + v * knotty));
        // The way back to the middle of the branch, so the shader can thin it as it burns away.
        looks.push(...n.map((v) => v * knotty), tone + 2 * Math.round(sky[first + i]!));
      }
    }
    for (let ring = 0; ring < count + 1; ring++) for (let k = 0; k < SIDES; k++) {
      const a = base + ring * SIDES + k, b = base + ring * SIDES + ((k + 1) % SIDES);
      indices.push(a, b, b + SIDES, a, b + SIDES, a + SIDES);
    }
    first += count;
  });
  return { positions: Float32Array.from(positions), looks: Float32Array.from(looks), indices: Uint32Array.from(indices) };
}
