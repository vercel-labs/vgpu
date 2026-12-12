/** Runs `probe.wgsl` for the GPU test: one function of `improved-perlin-noise.wgsl` on many points. Test support only. */
import { compute, storage, type init } from 'vgpu/node';

import probeShader from './probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

export const MODE_NOISE3 = 0;
export const MODE_NOISE2 = 1;
export const MODE_GRADIENT = 2;
export const MODE_FBM = 3;

export interface ProbePoint {
  readonly p: readonly [number, number, number];
  readonly seed: number;
}

export interface FbmParams {
  readonly octaves: number;
  readonly lacunarity: number;
  readonly gain: number;
}

/** Evaluates `mode` on every point; four floats per point. */
export async function runProbe(
  gpu: NodeGpu,
  points: readonly ProbePoint[],
  mode: number,
  fbm: FbmParams = { octaves: 5, lacunarity: 2, gain: 0.5 },
): Promise<Float32Array> {
  const count = points.length;
  const packed = new ArrayBuffer(count * 16);
  const floats = new Float32Array(packed);
  const words = new Uint32Array(packed);
  points.forEach(({ p, seed }, i) => {
    floats.set(p, i * 4);
    words[i * 4 + 3] = seed >>> 0;
  });
  const source = storage(gpu, packed.byteLength, 'read');
  const destination = storage(gpu, packed.byteLength, 'read-write');
  source.write(packed);
  const kernel = compute(gpu, probeShader, {
    label: 'improved-perlin-noise-probe',
    set: { probe: { mode, count, ...fbm }, inputs: source, outputs: destination },
  });
  try {
    kernel.dispatch(Math.ceil(count / 64));
    return new Float32Array(await destination.read());
  } finally {
    kernel.dispose();
  }
}

/** Points with every coordinate rounded to f32 (what the shader receives), from a fixed seed. */
export function randomPoints(count: number, extent: number, seed = 0x51ed27): ProbePoint[] {
  let state = seed;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const points: ProbePoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const p = [0, 0, 0].map(() => Math.fround((next() * 2 - 1) * extent)) as [number, number, number];
    points.push({ p, seed: i % 7 === 0 ? 0 : Math.floor(next() * 4294967296) });
  }
  return points;
}
