import { effect, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import recess from './recess.wgsl';
export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const draw = effect(gpu, recess);
  return {
    encode(f: Frame, out: Target | Surface, time: number) {
      draw.set({ view: [...out.size, time, 0] });
      f.pass(out, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
