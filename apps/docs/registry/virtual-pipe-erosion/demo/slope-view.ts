import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createVirtualPipeErosion } from '../erosion';
import shader from './slope.wgsl';

export const SLOPE_VIEW_TIME = 3;
export async function createSlopeView(gpu: Gpu, _output: Target | Surface) {
  const size = 64;
  const initial = new Float32Array(size*size*4);
  for (let i=0; i<size*size; i++) initial[4*i] = 7 - Math.floor(i/size)*0.1;
  initial[(size*3+32)*4+3] = 1;
  const sim = await createVirtualPipeErosion(gpu,{size,initial});
  const view = effect(gpu,shader,{set:{state:sim.state}});
  let baked = false;
  return {
    encode(frame: Frame, current: Target | Surface, time: number) {
      if (!baked && time > 0) {
        for (let i=0;i<145;i++) sim.encode(frame,0.05);
        baked = true;
      }
      view.set({view:{size:current.size}});
      frame.pass(current,view);
    },
    dispose() { view.dispose(); sim.dispose(); },
  };
}
