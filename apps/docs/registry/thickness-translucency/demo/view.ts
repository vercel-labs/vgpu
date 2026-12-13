import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import shader from './leaf.wgsl';
export async function createLeafView(gpu: Gpu, output: Target | Surface) {
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const leaf = effect(gpu, shader);
  const present = createPresent(gpu);
  return {
    encode(frame: Frame, current: Target | Surface) {
      const [w, h] = current.size;
      if (w !== picture.size[0] || h !== picture.size[1]) picture.resize(current.size);
      leaf.set({ size: [w, h] });
      frame.pass(picture, leaf);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      leaf.dispose();
      releaseTarget(picture);
    },
  };
}
