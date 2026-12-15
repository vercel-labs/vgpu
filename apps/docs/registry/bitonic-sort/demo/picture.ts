import { effect, storage, type Frame, type Gpu, type Target } from 'vgpu';
import { createBitonicSort } from '../bitonic-sort';
import shader from './bars.wgsl';

// Shuffle heights together with their colour indices. The fragment shader
// reads both buffers directly; only the sorting network orders the lower row.
export async function createPicture(gpu: Gpu) {
  const count = 64;
  const sort = await createBitonicSort(gpu, { count });
  const input = storage(gpu, count * 8, 'read-write');
  const output = storage(gpu, count * 8, 'read-write');
  const bars = effect(gpu, shader, { set: { unsorted: input, ordered: output } });
  const records = new Uint32Array(2 * count);
  return {
    encode(frame: Frame, target: Target, time: number) {
      const tick = Math.floor(time * 3);
      for (let i = 0; i < count; i++) {
        const key = (i * 37 + tick * 7) % count;
        records[2 * i] = key;
        records[2 * i + 1] = Math.floor(key / 8);
      }
      input.write(records);
      sort.encode(frame, input, output);
      bars.set({ size: [...target.size] });
      frame.pass(target, bars);
    },
    dispose() {
      bars.dispose();
      sort.dispose();
      for (const buffer of [input, output]) (buffer as { destroy?: () => void }).destroy?.();
    },
  };
}
