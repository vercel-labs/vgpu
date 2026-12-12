/** Runs `probe.wgsl` for the GPU test: curlNoise3 on many inputs. Test support only. */
import { compute, storage, type init } from 'vgpu/node';

import probeShader from './probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

export interface ProbeInput {
  readonly p: readonly [number, number, number];
  readonly time: number;
  readonly seed: number;
}

export async function runProbe(gpu: NodeGpu, inputs: readonly ProbeInput[]): Promise<Float32Array> {
  const count = inputs.length;
  const packed = new Float32Array(count * 4);
  const seeds = new Uint32Array(count);
  inputs.forEach(({ p, time, seed }, i) => {
    packed.set([...p, time], i * 4);
    seeds[i] = seed >>> 0;
  });
  const source = storage(gpu, packed.byteLength, 'read');
  const seedBuffer = storage(gpu, Math.max(seeds.byteLength, 16), 'read');
  const outputs = storage(gpu, packed.byteLength, 'read-write');
  source.write(packed);
  seedBuffer.write(seeds);
  const kernel = compute(gpu, probeShader, { label: 'curl-noise-probe', set: { probe: { count }, inputs: source, seeds: seedBuffer, outputs } });
  try {
    kernel.dispatch(Math.ceil(count / 64));
    return new Float32Array(await outputs.read());
  } finally {
    kernel.dispose();
  }
}

/** Inputs with f32 positions in [-extent, extent]^3, f32 times in [0, 100] and seeds, from a fixed seed. */
export function randomInputs(count: number, extent: number, seed = 0xbb67ae85): ProbeInput[] {
  let state = seed;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, (_, i) => ({
    p: [0, 0, 0].map(() => Math.fround((next() * 2 - 1) * extent)) as unknown as [number, number, number],
    time: Math.fround(next() * 100),
    seed: i % 4 === 0 ? 0 : Math.floor(next() * 4294967296),
  }));
}
