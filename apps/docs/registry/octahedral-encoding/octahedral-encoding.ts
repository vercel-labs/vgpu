type Pair = readonly [number, number];
type Direction = readonly [number, number, number];

const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(x, limit));
const sign = (x: number) => x < 0 ? -1 : 1;

export function octEncode(n: Direction): Pair {
  if (!n.every(v => Math.abs(v) <= 1)) throw new RangeError('n components must be in [-1,1]');
  const [x, y, z] = n;
  const length = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!length) return [0, 0];
  if (z >= 0) return [x / length, y / length];
  return [sign(x) * (1 - Math.abs(y) / length), sign(y) * (1 - Math.abs(x) / length)];
}

export function octDecode(p: Pair): Direction {
  if (!p.every(Number.isFinite)) throw new RangeError('p must be finite');
  let x = clamp(p[0], 1);
  let y = clamp(p[1], 1);
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    x += sign(x) * z;
    y += sign(y) * z;
  }
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

export function octEncodePrecise(n: Direction, bits: number): Pair {
  if (bits !== 8 && bits !== 12) throw new RangeError('bits must be 8 or 12');
  const q = 2 ** (bits - 1) - 1;
  const [x, y] = octEncode(n);
  let best: Pair = [0, 0];
  let score = -Infinity;
  for (const a of [Math.floor(x * q), Math.ceil(x * q)]) {
    for (const b of [Math.floor(y * q), Math.ceil(y * q)]) {
      const p: Pair = [a / q, b / q];
      const [u, v, w] = octDecode(p);
      const dot = u * n[0] + v * n[1] + w * n[2];
      if (dot > score) {
        best = p;
        score = dot;
      }
    }
  }
  return best;
}

export function octWrap(p: Pair): Pair {
  if (!p.every(Number.isFinite)) throw new RangeError('p must be finite');
  let x = clamp(p[0], 3);
  let y = clamp(p[1], 3);
  if (Math.abs(x) > 1) [x, y] = [2 * sign(x) - x, -y];
  if (Math.abs(y) > 1) [x, y] = [-x, 2 * sign(y) - y];
  return [x, y];
}
