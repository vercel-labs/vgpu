import { effect, type Frame, type Gpu, type Target } from 'vgpu';
import shader from './limb.wgsl';

export const TIME = 0;

export async function createNishitaPicture(gpu: Gpu) {
  const limb = effect(gpu, shader, { label: 'nishita-limb' });
  return {
    encode(frame: Frame, output: Target, time: number) {
      limb.set({ camera: { size: output.size, time, _pad: 0 } });
      frame.pass(output, limb);
    },
    dispose() { limb.dispose(); },
  };
}
