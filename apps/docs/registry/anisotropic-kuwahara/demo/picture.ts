import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createAnisotropicKuwahara } from '../anisotropic-kuwahara';
import sceneShader from './scene.wgsl';

export async function createPicture(gpu: Gpu, output: Target | Surface) {
  const scene = effect(gpu, sceneShader);
  const input = target(gpu, { size: output.size, format: 'rgba16float' });
  const painted = target(gpu, { size: output.size, format: 'rgba16float' });
  const filter = createAnisotropicKuwahara(gpu, { radius: 6, sectors: 8 });
  const present = createPresent(gpu);
  return {
    encode(frame: Frame, destination: Target | Surface, time: number) {
      const [width, height] = destination.size;
      if (!width || !height) return;
      if (width !== input.size[0] || height !== input.size[1]) {
        input.resize(destination.size);
        painted.resize(destination.size);
        filter.resize(destination.size);
      }
      scene.set({ scene: { size: [width, height], time } });
      frame.pass(input, scene);
      filter.encode(frame, input, painted);
      present.encode(frame, destination, input, painted, { split: Math.round(width / 2), divider: 2, dividerGrey: 0.8 });
    },
    dispose() {
      present.dispose();
      filter.dispose();
      scene.dispose();
      releaseTarget(input);
      releaseTarget(painted);
    },
  };
}
