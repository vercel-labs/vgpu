import { createHistogramPreservingTiling } from '../histogram-preserving-tiling';
import { originalMap } from './maps';
import { stone } from './stone';
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const bytes = stone(64);
  const original = originalMap(gpu, bytes, 64);
  const { dispose, ...maps } = createHistogramPreservingTiling(gpu, bytes, 64, 64);
  const bindings = { ...maps, original };
  const draw = effect(gpu, shader, { set: bindings, label: 'histogram-preserving-tiling' });
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      draw.set({ view: { size: [...output.size], time } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
      original.destroy();
      dispose();
    },
  };
}
