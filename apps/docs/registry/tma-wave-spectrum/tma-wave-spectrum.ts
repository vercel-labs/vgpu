import { compute, storage, type Compute, type Gpu, type Frame } from 'vgpu';
import { createFftOcean, type FftOcean } from '../fft-ocean/fft-ocean';
import initialShader from './passes/initial.wgsl';
import { tmaParams, type TmaParams } from './reference';

export { tmaParams, tmaSpectrum, tmaDirectionalSpreading, type TmaParams } from './reference';

export async function createTmaWaveSpectrum(gpu: Gpu, options: Partial<TmaParams> = {}) {
  let params = tmaParams(options);
  const initial = storage(gpu, 256 * 256 * 16, 'read-write');
  let kernel: Compute | undefined;
  let field: FftOcean | undefined;
  let dirty = true;
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    field?.dispose();
    kernel?.dispose();
    (initial as { destroy?: () => void }).destroy?.();
  }
  try {
    kernel = compute(gpu, initialShader, { label: 'tma-initial', set: { initial, params } });
    await kernel.compile();
    field = await createFftOcean(gpu, { initialSpectrum: initial, depth: params.depth, patchSize: params.patchSize });
  } catch (error) {
    dispose();
    throw error;
  }
  const ocean = field;
  const build = kernel;
  return {
    get ocean() { return ocean; },
    set(values: Partial<TmaParams>) {
      if (disposed) throw new Error('tma-wave-spectrum: set after dispose');
      const next = tmaParams({ ...params, ...values });
      if ((Object.keys(next) as (keyof TmaParams)[]).every(k => params[k] === next[k])) return;
      ocean.set({ depth: next.depth, patchSize: next.patchSize });
      params = next;
      dirty = true;
    },
    encode(frame: Frame, time: number) {
      if (disposed) throw new Error('tma-wave-spectrum: encode after dispose');
      if (!Number.isFinite(time)) throw new RangeError('time must be finite');
      if (dirty) {
        build.set({ params });
        frame.computePass({ label: 'tma-spectrum' }, pass => pass.dispatch(build, 32, 32));
      }
      ocean.encode(frame, time);
      dirty = false;
    },
    dispose,
  };
}
