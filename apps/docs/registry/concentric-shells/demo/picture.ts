import { effect, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import { createConcentricShells } from '../concentric-shells';
import shader from './bee.wgsl';

export async function createPicture(
  gpu: Gpu,
  _output: Target | Surface,
  controls = { layers: 32, turn: -24, motion: true }
) {
  const coat = await createConcentricShells(gpu);
  const bee = effect(gpu, shader, { set: { strands: coat.volume, linearSampler: coat.sampler } });
  let baked = false;
  return {
    encode(f: Frame, out: Target | Surface, time: number) {
      if (!baked) {
        coat.encode(f);
        baked = true;
      }
      coat.set({ layers: controls.layers });
      const t = controls.motion ? time : 0;
      bee.set({
        view: [...out.size, (controls.turn * Math.PI) / 180 + 0.14 * Math.sin(t * 1.4), coat.layers],
        seconds: t,
      });
      f.pass(out, bee);
    },
    dispose() {
      bee.dispose();
      coat.dispose();
    },
  };
}
