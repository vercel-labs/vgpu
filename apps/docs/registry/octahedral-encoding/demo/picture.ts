import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const draw = effect(gpu, shader, { label: 'octahedral-encoding' });
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      draw.set({ view: { size: [...output.size], time } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
