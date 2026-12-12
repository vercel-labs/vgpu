/** Runs `probe.wgsl` for the GPU test: one function of `simplex-noise.wgsl` on many points. Test support only. */
import { compute, storage, type init } from 'vgpu/node';

import probeShader from './probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

export const MODE_NOISE2 = 0;
export const MODE_NOISE3 = 1;
export const MODE_NOISE4 = 2;
export const MODE_GRADIENT3 = 3;

export interface ProbePoint {
  readonly p: readonly [number, number, number, number];
  readonly seed: number;
}

export async function runProbe(gpu: NodeGpu, points: readonly ProbePoint[], mode: number): Promise<Float32Array> {
  const count = points.length;
  const coordinates = new Float32Array(count * 4);
  const seeds = new Uint32Array(count);
  points.forEach(({ p, seed }, i) => {
    coordinates.set(p, i * 4);
    seeds[i] = seed >>> 0;
  });
  const pointBuffer = storage(gpu, coordinates.byteLength, 'read');
  const seedBuffer = storage(gpu, Math.max(seeds.byteLength, 16), 'read');
  const outputs = storage(gpu, coordinates.byteLength, 'read-write');
  pointBuffer.write(coordinates);
  seedBuffer.write(seeds);
  const kernel = compute(gpu, probeShader, {
    label: 'simplex-noise-probe',
    set: { probe: { mode, count }, points: pointBuffer, seeds: seedBuffer, outputs },
  });
  try {
    kernel.dispatch(Math.ceil(count / 64));
    return new Float32Array(await outputs.read());
  } finally {
    kernel.dispose();
  }
}

/** Points with f32 coordinates in [-extent, extent]^4 and seeds, from a fixed seed. */
export function randomPoints(count: number, extent: number, seed = 0x6a09e667): ProbePoint[] {
  let state = seed;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, (_, i) => ({
    p: [0, 0, 0, 0].map(() => Math.fround((next() * 2 - 1) * extent)) as unknown as [number, number, number, number],
    seed: i % 5 === 0 ? 0 : Math.floor(next() * 4294967296),
  }));
}
