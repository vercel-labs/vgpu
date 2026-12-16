import { pcgHashCpu, pcgHashToUnitCpu } from '../pcg-hash/pcg-hash';

export interface TonalArtMapOptions {
  /** Number of non-white layers. Use six with the supplied WGSL. */
  tones?: number;
  /** Custom mip count, starting from a 32px tile. */
  levels?: number;
  /** Candidate strokes to try per accepted mark. */
  strokes?: number;
}
export interface TonalArtMapLevel {
  size: number;
  /** Row-major r8unorm ink, lightest layer first. */
  layers: Uint8Array<ArrayBuffer>[];
}

interface Stroke {
  u: number;
  v: number;
  slope: number;
  length: number;
  vertical: boolean;
}

// Walk the major axis once. UV length and origin survive magnification but the
// footprint stays one texel wide. Wrapping both coordinates makes the tile periodic.
function mark(image: Uint8Array, n: number, s: Stroke, write: boolean) {
  let gain = 0;
  const start = Math.round(n * s.u);
  const count = Math.round(n * s.length);
  for (let k = 0; k < count; k++) {
    const x = (start + k) % n;
    const y = n * s.v + (start + k + 0.5 - n * s.u) * s.slope - 0.5;
    const row = Math.floor(y);
    for (let d = 0; d < 2; d++) {
      const r = (row + d + n) % n;
      const i = s.vertical ? x * n + r : r * n + x;
      const coverage = Math.round(255 * (1 - Math.abs(y - row - d)));
      const delta = coverage - image[i]!;
      if (delta > 0) {
        gain += delta;
        if (write) image[i] = coverage;
      }
    }
  }
  return gain;
}

/** Build offline or once at startup. Mip 0 is finest, ready for WebGPU upload. */
export function buildTonalArtMap({
  tones = 6,
  levels = 4,
  strokes = 12,
}: TonalArtMapOptions = {}): TonalArtMapLevel[] {
  for (const [name, count, max] of [
    ['tones', tones, 6],
    ['levels', levels, 5],
    ['strokes', strokes, 64],
  ] as const) {
    if (!Number.isInteger(count) || count < 1 || count > max)
      throw new RangeError(`${name} must be an integer from 1 to ${max}`);
  }
  let seed = 0;
  const random = () => pcgHashToUnitCpu(pcgHashCpu(seed++));
  const map = Array.from({ length: levels }, (_, i): TonalArtMapLevel => ({ size: 32 << i, layers: [] }));
  for (let t = 0; t < tones; t++) {
    const target = (0.84 * (t + 1)) / tones;
    for (const { size, layers } of map) layers.push(layers.at(-1)?.slice() ?? new Uint8Array(size * size));
    for (let level = 0; level < levels; level++) {
      const { size, layers } = map[level]!;
      const image = layers[t]!;
      let total = image.reduce((a, b) => a + b, 0);
      // Prefer new coverage per unit length. Unlike the paper's pyramid search,
      // only score this level; propagate the winning stroke to every finer one.
      while (total < target * 255 * size * size) {
        let best: Stroke | undefined;
        let score = 0;
        for (let j = 0; j < strokes; j++) {
          const candidate = {
            u: Math.floor(random() * size) / size,
            v: random(),
            slope: -0.38 + 0.14 * random(),
            length: Math.round((0.3 + 0.65 * random()) * size) / size,
            vertical: target > 0.42 && (target < 0.8 || random() < 0.5),
          };
          const gain = mark(image, size, candidate, false) / candidate.length;
          if (gain > score) {
            best = candidate;
            score = gain;
          }
        }
        if (!best) continue;
        total += mark(image, size, best, true);
        for (let i = level + 1; i < levels; i++) {
          const finer = map[i]!;
          mark(finer.layers[t]!, finer.size, best, true);
        }
      }
    }
  }
  return map.reverse();
}

export function tonalArtMapWeightsCpu(tone: number): number[] {
  const x = 6 * Math.min(1, Math.max(0, tone));
  return Array.from({ length: 6 }, (_, i) => Math.max(0, 1 - Math.abs(x - i - 1)));
}
export function tonalArtMapBlendCpu(weights: readonly number[], ink: readonly number[]): number {
  if (weights.length !== 6 || ink.length !== 6)
    throw new RangeError('Expected six weights and six ink samples');
  return weights.reduce((paper, w, i) => paper - w * ink[i]!, 1);
}
