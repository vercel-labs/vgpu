import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './view.wgsl';

export async function createView(gpu: Gpu) {
  const draw = effect(gpu, shader, { label: 'volume-segment' });
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      const [width, height] = output.size;
      draw.set({ view: { size: [width, height], time } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
