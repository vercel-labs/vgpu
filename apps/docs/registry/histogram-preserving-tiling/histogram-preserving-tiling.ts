import { pcgHash2dCpu } from '../pcg-hash/pcg-hash';

// Integrate the normal density over each byte bin once. The forward table is
// its discrete inverse; the table used after blending goes the other way.
function normalCdf(z: number) {
  const step = z / 256;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += Math.exp(-0.5 * ((i + 0.5) * step) ** 2);
  return 0.5 + step * sum / Math.sqrt(2 * Math.PI);
}
const cdf = Array.from({ length: 256 }, (_, i) => normalCdf(6 * (i / 255 - 0.5)));

export function tilingPrepare(input: Uint8Array, width: number, height: number) {
  if (!Number.isSafeInteger(width) || width < 1) throw new RangeError('width must be a positive integer');
  if (!Number.isSafeInteger(height) || height < 1) throw new RangeError('height must be a positive integer');
  if (!(input instanceof Uint8Array) || input.length !== width * height) throw new RangeError('input must contain width × height bytes');
  const counts = new Uint32Array(256);
  for (const b of input) counts[b]!++;
  const forward = new Uint8Array(256);
  const inverse = new Uint8Array(256);
  let total = 0;
  let g = 0;
  let j = 0;
  for (let b = 0; b < 256; b++) {
    const rank = (total + counts[b]! / 2) / input.length;
    while (g < 255 && (cdf[g]! + cdf[g + 1]!) / 2 <= rank) g++;
    forward[b] = g;
    total += counts[b]!;
    while (j < 256 && cdf[j]! * input.length < total) inverse[j++] = b;
  }
  return { gaussian: Uint8Array.from(input, x => forward[x]!), inverse };
}

export function tilingSample(input: ReturnType<typeof tilingPrepare>, width: number, uv: readonly [number, number]): number {
  const height = input.gaussian.length / width;
  if (!(width > 0 && height > 0 && Number.isInteger(width) && Number.isInteger(height))) throw new RangeError('invalid width');
  if (input.inverse.length !== 256) throw new RangeError('inverse must have 256 entries');
  if (!uv.every(x => Math.abs(x) <= 65536)) throw new RangeError('uv outside supported range');
  const y = uv[1] * 4 / Math.sqrt(3);
  const x = 2 * uv[0] - y / 2;
  const a = Math.floor(x);
  const b = Math.floor(y);
  const u = x - a;
  const v = y - b;
  function patch(i: number, j: number) {
    const [dx, dy] = pcgHash2dCpu([i >>> 0, j >>> 0]);
    const px = uv[0] * width - 0.5;
    const py = uv[1] * height - 0.5;
    const fx = px - Math.floor(px);
    const fy = py - Math.floor(py);
    function read(s: number, t: number) {
      const col = ((Math.floor(px) + s + dx) % width + width) % width;
      const row = ((Math.floor(py) + t + dy) % height + height) % height;
      return input.gaussian[row * width + col]! - 127.5;
    }
    return (1 - fy) * ((1 - fx) * read(0, 0) + fx * read(1, 0)) + fy * ((1 - fx) * read(0, 1) + fx * read(1, 1));
  }
  const high = u + v > 1;
  const w0 = Math.abs(1 - u - v);
  const w1 = high ? 1 - v : u;
  const w2 = high ? 1 - u : v;
  const sum = w0 * (high ? patch(a + 1, b + 1) : patch(a, b)) + w1 * patch(a + 1, b) + w2 * patch(a, b + 1);
  const index = Math.round(127.5 + sum / Math.hypot(w0, w1, w2));
  return input.inverse[Math.min(255, Math.max(0, index))]! / 255;
}
