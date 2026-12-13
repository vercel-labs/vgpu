import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createEdgeAdaptiveUpscale } from '../edge-adaptive-upscale';
import rings from './rings.wgsl';

function half([w,h]: readonly [number,number]): [number,number] {
  return [Math.ceil(w/2),Math.ceil(h/2)];
}
export async function createView(gpu: Gpu, output: Target | Surface) {
  const input = target(gpu, { size: half(output.size), format: 'rgba8unorm' });
  const draw = effect(gpu, rings);
  const upscale = createEdgeAdaptiveUpscale(gpu, { size: output.size });
  function scene(frame: Frame, dest: Target, time: number) {
    draw.set({ rings: { size:dest.size, time } });
    frame.pass(dest,draw);
  }
  return {
    input, scene,
    resolve(frame: Frame) {
      upscale.encode(frame,input,output);
    },
    encode(frame: Frame,dest: Target | Surface,time = 0) {
      input.resize(half(dest.size));
      upscale.resize(dest.size);
      scene(frame,input,time);
      upscale.encode(frame,input,dest);
    },
    dispose() {
      upscale.dispose();
      draw.dispose();
      input.color.destroy();
    },
  };
}
