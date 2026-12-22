import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './view.wgsl';

export async function createView(gpu: Gpu) {
  const draw = effect(gpu, shader, { label: 'blackbody-color' });
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      const [width, height] = output.size;
      draw.set({ view: { size: [width, height], time, pad: 0 } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
