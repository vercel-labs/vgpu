import { effect, target, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createVarianceShadowMaps } from '../variance-shadow-maps';
import casters from './casters.wgsl';
import screen from './screen.wgsl';

export async function createPicture(gpu: Gpu, _output: Surface | Target) {
  const size = 128;
  const map = createVarianceShadowMaps(gpu, { size });
  const depth = target(gpu, { size: [size, size], format: 'r32float' });
  const cast = effect(gpu, casters, { set: { side: size } });
  const view = effect(gpu, screen, { set: { image: map.levels[2]!, hard: depth } });
  return {
    encode(f: Frame, output: Surface | Target, time: number) {
      f.pass(depth, cast);
      map.encode(f, depth.color);
      view.set({ view: [...output.size, time, 0] });
      f.pass(output, view);
    },
    dispose() {
      view.dispose();
      cast.dispose();
      map.dispose();
      releaseTarget(depth);
    },
  };
}
