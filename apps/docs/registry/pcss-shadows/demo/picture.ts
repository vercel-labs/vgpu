import { effect, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import arcade from './arcade.wgsl';
import picture from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const depths = target(gpu, { size: [1536, 1536], format: 'rgba16float' });
  const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
  const cast = effect(gpu, arcade);
  const shade = effect(gpu, picture);
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      frame.pass(depths, cast);
      shade.set({ depths, nearest, view: { size: output.size, time } });
      frame.pass(output, shade);
    },
    dispose() {
      shade.dispose();
      cast.dispose();
      releaseTarget(depths);
    },
  };
}
