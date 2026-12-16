import { effect, frame, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import noise from './noise.wgsl';
import study from './study.wgsl';

export async function createPicture(gpu: Gpu) {
  const shifts = target(gpu, { size: [512, 1], format: 'rgba8unorm' });
  const fill = effect(gpu, noise);
  frame(gpu, f => f.pass(shifts, fill));
  const draw = effect(gpu, study, { set: { shifts } });
  return {
    encode(f: Frame, output: Surface | Target, time = 0) {
      draw.set({ view: { size: [...output.size], time } });
      f.pass(output, draw);
    },
    dispose() {
      draw.dispose();
      fill.dispose();
      shifts.color.destroy();
    },
  };
}
