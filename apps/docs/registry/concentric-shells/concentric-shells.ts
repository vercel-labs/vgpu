import { compute, sampler, texture, type Frame, type Gpu } from 'vgpu';
import bake from './passes/bake.wgsl';

function checked(layers: number) {
  if (!Number.isInteger(layers) || layers < 1 || layers > 64)
    throw new RangeError('concentric-shells: layers must be an integer from 1 to 64');
  return layers;
}

/** Encode once before sampling. Changing draw density never invalidates the volume. */
export async function createConcentricShells(gpu: Gpu, options: { layers?: number } = {}) {
  let layers = checked(options.layers ?? 32);
  const linear = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const volume = texture(gpu, {
    kind: '3d',
    size: [128, 128, 32],
    format: 'rgba8unorm',
    usage: ['texture_binding', 'storage_binding'],
  });
  let disposed = false;
  function live() {
    if (disposed) throw new Error('concentric-shells: called after dispose()');
  }
  let kernel: ReturnType<typeof compute> | undefined;
  try {
    const pass = compute(gpu, bake, { set: { strands: volume } });
    kernel = pass;
    await pass.compile();
    return {
      volume,
      sampler: linear,
      get layers() {
        return layers;
      },
      set(values: { layers: number }) {
        live();
        layers = checked(values.layers);
      },
      encode(frame: Frame) {
        live();
        frame.computePass({ label: 'concentric-shells bake' }, (p) => p.dispatch(pass, 16, 16, 32));
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        pass.dispose();
        volume.destroy();
      },
    } as const;
  } catch (error) {
    kernel?.dispose();
    volume.destroy();
    throw error;
  }
}
