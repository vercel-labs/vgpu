import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createLumaEdgeAa } from '../luma-edge-aa';
import paper from './paper.wgsl';

export async function createView(gpu: Gpu, output: Target | Surface) {
  const input = target(gpu, { size: output.size, format: 'rgba8unorm' });
  const draw = effect(gpu, paper);
  const aa = createLumaEdgeAa(gpu);
  return {
    resolve(frame: Frame) {
      aa.encode(frame, input, output);
    },
    encode(frame: Frame, dest: Target | Surface, time = 0) {
      input.resize(dest.size);
      draw.set({ paper: { size: dest.size, angle: time * 0.08 } });
      frame.pass(input, draw);
      aa.encode(frame, input, dest);
    },
    dispose() {
      aa.dispose();
      draw.dispose();
      input.color.destroy();
    },
  };
}
