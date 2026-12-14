import { effect, target, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import { createTemporalReprojectionAa, temporalReprojectionAaJitter } from '../temporal-reprojection-aa';
import filament from './filament.wgsl';
import display from './display.wgsl';

export async function createView(gpu: Gpu, output: Target | Surface) {
  const size = output.size;
  const aa = createTemporalReprojectionAa(gpu, { size });
  const image = target(gpu, { size, format: 'rgba16float' });
  const motion = target(gpu, { size, format: 'rgba16float', clearColor: [0,0,1,1] });
  const draw = effect(gpu, filament);
  const show = effect(gpu, display);
  let index = 0;
  function resolve(frame: Frame) {
    aa.encode(frame, image, motion);
  }
  return {
    resolve,
    encode(frame: Frame, dest: Target | Surface) {
      if (dest.size[0] !== image.size[0] || dest.size[1] !== image.size[1]) {
        aa.resize(dest.size);
        image.resize(dest.size);
        motion.resize(dest.size);
        index = 0;
      }
      draw.set({ loom: { size: dest.size, jitter: temporalReprojectionAaJitter(index % 32) } });
      frame.pass(image, draw);
      frame.pass(motion, () => {});
      aa.set({ feedback: Math.min(index / (index + 1), 0.95) });
      resolve(frame);
      show.set({ src: aa.texture, raw: image });
      frame.pass(dest, show);
      index++;
    },
    dispose() {
      aa.dispose();
      draw.dispose();
      show.dispose();
      image.color.destroy();
      motion.color.destroy();
    },
  };
}
