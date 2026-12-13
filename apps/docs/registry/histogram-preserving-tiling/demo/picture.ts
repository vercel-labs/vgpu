import { maps } from './maps';
import { stone } from './stone';
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const bindings = maps(gpu, stone(128), 128);
  const draw = effect(gpu, shader, { set: bindings, label: 'histogram-preserving-tiling' });
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      draw.set({ view: { size: [...output.size], time } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
      bindings.gaussian.gpu.destroy();
      bindings.inverse.gpu.destroy();
    },
  };
}
