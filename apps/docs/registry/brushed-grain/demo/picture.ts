import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './study.wgsl';

export async function createGrainView(gpu: Gpu) {
  const study = effect(gpu, shader);
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      study.set({ view: { size: [...output.size], time } });
      frame.pass(output, study);
    },
    dispose() {
      study.dispose();
    },
  };
}
