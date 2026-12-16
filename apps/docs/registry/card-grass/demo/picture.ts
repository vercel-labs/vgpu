import { draw, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import shader from './card.wgsl';
export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const field = draw(gpu, { shader, vertices: 18, instances: 96 * 24, depth: false });
  return {
    encode(f: Frame, out: Target | Surface, time: number) {
      field.set({ view: [...out.size, time, 0] });
      f.pass({ target: out, clear: [0.06, 0.13, 0.21, 1] }, field);
    },
    dispose() {
      field.dispose();
    },
  };
}
