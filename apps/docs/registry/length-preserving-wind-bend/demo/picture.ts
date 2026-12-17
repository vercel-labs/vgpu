import { draw, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import shader from './garden.wgsl';
export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const field = draw(gpu, { shader, vertices: 72 + 21 * 48, instances: 5 * 16, depth: false });
  return {
    encode(f: Frame, out: Target | Surface, time: number) {
      field.set({ view: [...out.size, time, 0] });
      f.pass({ target: out, clear: [0.075, 0.105, 0.205, 1] }, field);
    },
    dispose() {
      field.dispose();
    },
  };
}
