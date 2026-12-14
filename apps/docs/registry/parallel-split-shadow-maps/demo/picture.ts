import { effect, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { parallelSplitShadowSplits } from '../parallel-split-shadow-maps';
import screen from './screen.wgsl';
export async function createPicture(gpu: Gpu, _output: Surface | Target) {
  const camera = {
    position: [0, 3, 0],
    forward: [0, 0, -1],
    up: [0, 1, 0],
    near: 1,
    far: 60,
    aspect: 16 / 9,
    fovY: 1,
  } as const;
  const { ends } = parallelSplitShadowSplits(camera, { direction: [1, -2, 0] }, 4);
  const view = effect(gpu, screen, { set: { ends } });
  return {
    encode(f: Frame, out: Surface | Target, time: number) {
      view.set({ view: [...out.size, time, 0] });
      f.pass(out, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
