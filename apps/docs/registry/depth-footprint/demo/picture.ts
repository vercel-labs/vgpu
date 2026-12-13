import { effect, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import layers from './layers.wgsl';
import compare from './compare.wgsl';

export async function createView(gpu: Gpu) {
  const depths = target(gpu, { size: [76,76], format: 'rgba8unorm' });
  const draw = effect(gpu, layers);
  const split = effect(gpu, compare, { set: {
    depths, point: sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' }),
  } });
  return {
    encode(f: Frame, output: Target | Surface, time = 0) {
      draw.set({ angle: time * .16 });
      split.set({ size: output.size });
      f.pass(depths,draw);
      f.pass(output,split);
    },
    dispose() {
      split.dispose();
      draw.dispose();
      depths.color.destroy();
    },
  };
}
