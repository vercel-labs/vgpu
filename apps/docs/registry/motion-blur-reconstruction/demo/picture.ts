import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createMotionBlurReconstruction } from '../motion-blur-reconstruction';
import lights from './lights.wgsl';
export async function createPicture(gpu: Gpu, output: Surface | Target) {
  const size = output.size;
  const inputs = target(gpu, {
    size,
    colors: [{ format: 'rgba16float' }, { format: 'rg16float' }, { format: 'r32float' }],
  });
  const scene = effect(gpu, lights);
  const motion = createMotionBlurReconstruction(gpu, { size });
  const present = createPresent(gpu);
  return {
    encode(f: Frame, out: Surface | Target, time: number) {
      if (out.size.some((v, i) => v !== inputs.size[i])) {
        motion.resize(out.size);
        inputs.resize(out.size);
      }
      scene.set({ view: [...out.size, time, 0] });
      f.pass(inputs, scene);
      motion.encode(f, inputs.colors[0]!, inputs.colors[1]!, inputs.colors[2]!);
      present.encode(f, out, motion.output);
    },
    dispose() {
      present.dispose();
      motion.dispose();
      scene.dispose();
      releaseTarget(inputs);
    },
  };
}
