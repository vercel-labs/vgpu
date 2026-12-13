import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createJumpFlood } from '../jump-flood';
import maskShader from './mask.wgsl';
import contours from './contours.wgsl';

export async function createPicture(gpu: Gpu) {
  const mask = target(gpu, {size: [1,1], format: 'rgba8unorm'});
  const draw = effect(gpu, maskShader);
  const flood = createJumpFlood(gpu, {size: mask.size});
  const show = effect(gpu, contours);
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      const [w,h] = output.size;
      const scale = Math.min(1, 2048 / Math.max(w,h));
      const size = [Math.max(1, Math.round(w*scale)), Math.max(1, Math.round(h*scale))] as const;
      mask.resize(size);
      flood.resize(size);
      draw.set({view: {aspect: w/h, time}});
      frame.pass(mask,draw);
      flood.encode(frame,mask);
      show.set({field: flood.distance});
      frame.pass(output,show);
    },
    dispose() {
      show.dispose();
      flood.dispose();
      draw.dispose();
      mask.color.destroy();
    },
  };
}
