import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createSubpixelMorphologicalAa } from '../subpixel-morphological-aa';
import prism from './prism.wgsl';

import compare from './compare.wgsl';

export async function createView(gpu: Gpu, output: Target | Surface) {
  const input = target(gpu, { size: output.size, format: 'rgba8unorm' });
  const filtered = target(gpu, { size: output.size, format: 'rgba8unorm' });
  const split = effect(gpu,compare,{ set:{ inputImage:input, filtered } });
  const draw = effect(gpu, prism);
  const aa = createSubpixelMorphologicalAa(gpu,{ size:output.size });
  return {
    resolve(frame: Frame) {
      aa.encode(frame, input, output);
    },
    encode(frame: Frame, dest: Target | Surface, time = 0) {
      input.resize(dest.size);
      filtered.resize(dest.size);
      aa.resize(dest.size);
      draw.set({ prism: { size: dest.size, angle: time * 0.08 } });
      frame.pass(input, draw);
      aa.encode(frame, input, filtered);
      frame.pass(dest,split);
    },
    dispose() {
      split.dispose();
      filtered.color.destroy();
      aa.dispose();
      draw.dispose();
      input.color.destroy();
    },
  };
}
