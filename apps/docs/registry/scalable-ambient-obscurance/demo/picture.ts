import { effect, target, type Frame, type Gpu, type Surface, type Target, type Timer } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createScalableAmbientObscurance } from '../scalable-ambient-obscurance';
import stillLife from './still-life.wgsl';
import picture from './picture.wgsl';

export async function createPicture(gpu: Gpu, output: Surface | Target) {
  const depth = target(gpu, { size: output.size, format: 'r32float' });
  const ao = createScalableAmbientObscurance(gpu, {
    size: output.size,
    radius: 0.85,
    strength: 0.32,
    bias: 0.0007,
    fovY: 2 * Math.atan(0.36),
  });
  const cast = effect(gpu, stillLife),
    show = effect(gpu, picture);
  return {
    encode(frame: Frame, current: Surface | Target, time: number, timer?: Timer) {
      const size = current.size;
      if (size[0] !== depth.size[0] || size[1] !== depth.size[1]) {
        depth.resize(size);
        ao.resize(size);
      }
      cast.set({ view: { size, time } });
      frame.pass(depth, cast);
      ao.encode(frame, depth.color, timer);
      show.set({ image: ao.visibility });
      frame.pass(current, show);
    },
    dispose() {
      show.dispose();
      cast.dispose();
      ao.dispose();
      releaseTarget(depth);
    },
  };
}
