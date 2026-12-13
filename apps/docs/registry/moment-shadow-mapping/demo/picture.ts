import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createMomentShadowMap } from '../moment-shadow-map';
import screen from './screen.wgsl';
import picture from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const depths = target(gpu, { size: [512, 512], format: 'rgba16float' });
  const map = createMomentShadowMap(gpu);
  const cast = effect(gpu, screen);
  const shade = effect(gpu, picture);
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      frame.pass(depths, cast);
      map.encode(frame, depths.color);
      shade.set({ image: map.moments, view: { size: output.size, time } });
      frame.pass(output, shade);
    },
    dispose() {
      shade.dispose();
      cast.dispose();
      map.dispose();
      releaseTarget(depths);
    },
  };
}
