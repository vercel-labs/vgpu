import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createFlowXdogLines } from '../flow-xdog-lines';
import sceneShader from './scene.wgsl';

export async function createPicture(gpu: Gpu, output: Target | Surface) {
  const scene = effect(gpu, sceneShader);
  const input = target(gpu, { size: output.size, format: 'rgba16float' });
  const ink = target(gpu, { size: output.size, format: 'rgba16float' });
  const filter = createFlowXdogLines(gpu, { sigma: 1.4, k: 1.6, p: 20 });
  const present = createPresent(gpu);
  return {
    encode(frame: Frame, destination: Target | Surface, time: number) {
      const [width, height] = destination.size;
      if (!width || !height) return;
      if (width !== input.size[0] || height !== input.size[1]) {
        input.resize(destination.size);
        ink.resize(destination.size);
        filter.resize(destination.size);
      }
      scene.set({ scene: { size: [width, height], time } });
      frame.pass(input, scene);
      filter.encode(frame, input, ink);
      present.encode(frame, destination, input, ink, { split: Math.round(width / 2), divider: 2, dividerGrey: 0.8 });
    },
    dispose() {
      present.dispose();
      filter.dispose();
      scene.dispose();
      releaseTarget(input);
      releaseTarget(ink);
    },
  };
}
