import { effect, storage, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createVirtualPipeErosion, virtualPipeInitial } from '../erosion';
import shader from './slope.wgsl';

export const SLOPE_VIEW_TIME = 3;
export async function createSlopeView(gpu: Gpu, _output: Target | Surface) {
  const size = 256;
  const bed = Float32Array.from({length:size**2},(_,i) => {
    const x = i%size-128, y = Math.floor(i/size)-128;
    const radius = Math.hypot(x+4*Math.cos(y*0.12),y+5*Math.sin(x*0.073));
    let u=x*0.08, v=y*0.08, roughness=0;
    for (let k=0;k<5;k++) {
      roughness += Math.sin(u+Math.sin(v))*Math.cos(v)*3.5*0.48**k;
      [u,v] = [1.7*u+1.1*v,1.7*v-1.1*u];
    }
    return Math.max(0, 48-0.4*radius + roughness);
  });
  const initial = virtualPipeInitial(size,{bed});
  const original = storage(gpu,bed.byteLength,'read');
  original.write(bed);
  const sim = await createVirtualPipeErosion(gpu,{size,initial});
  sim.set({rain:0.016, evaporation:0.28, capacity:0.105, dissolve:0.8, deposit:1.4, depthRamp:0.55});
  const view = effect(gpu,shader,{set:{state:sim.state,original}});
  let baked = false;
  return {
    encode(frame: Frame, current: Target | Surface, time: number) {
      if (!baked && time > 0) {
        for (let i=0;i<960;i++) sim.encode(frame,0.017);
        baked = true;
      }
      view.set({view:{size:current.size}});
      frame.pass(current,view);
    },
    dispose() { view.dispose(); sim.dispose(); (original as {destroy?:()=>void}).destroy?.(); },
  };
}
