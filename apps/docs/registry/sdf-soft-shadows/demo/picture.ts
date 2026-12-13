import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import shader from './field.wgsl';

export async function createView(gpu: Gpu, output: Target | Surface) {
  const linear = target(gpu, { size: output.size, format: 'rgba16float' });
  const view = effect(gpu, shader, { label: 'sdf-soft-shadows' });
  const present = createPresent(gpu);
  return {
    encode(frame: Frame, current: Target | Surface, time: number) {
      const [width, height] = current.size;
      if (linear.size[0] !== width || linear.size[1] !== height) linear.resize([width, height]);
      view.set({ image: { size: [width, height], time, pad: 0 } });
      frame.pass(linear, view);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      view.dispose();
      releaseTarget(linear);
    },
  };
}
