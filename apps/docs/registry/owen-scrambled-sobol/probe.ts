/** Runs `probe.wgsl` for the GPU test: one function of `owen-scrambled-sobol.wgsl` on many inputs. Test support only. */
import { compute, storage, type init } from 'vgpu/node';

import probeShader from './probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

export const MODE_BITS = 0;
export const MODE_4D = 1;
export const MODE_SCRAMBLE = 2;
export const MODE_SOBOL = 3;
export const MODE_FLOATS = 4;
export const MODE_PLAIN = 5;

/** Evaluates `mode` on every input (index, dimension, seed, value) and returns four u32 per input. */
export async function runProbe(gpu: NodeGpu, inputs: readonly (readonly number[])[], mode: number): Promise<Uint32Array> {
  const count = inputs.length;
  const packed = new Uint32Array(count * 4);
  inputs.forEach((input, i) => packed.set([input[0] ?? 0, input[1] ?? 0, input[2] ?? 0, input[3] ?? 0], i * 4));
  const source = storage(gpu, packed.byteLength, 'read');
  const destination = storage(gpu, packed.byteLength, 'read-write');
  source.write(packed);
  const kernel = compute(gpu, probeShader, {
    label: 'owen-scrambled-sobol-probe',
    set: { probe: { mode, count }, inputs: source, outputs: destination },
  });
  try {
    kernel.dispatch(Math.ceil(count / 64));
    return new Uint32Array(await destination.read());
  } finally {
    kernel.dispose();
  }
}
