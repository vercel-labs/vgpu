import { effect, type Frame, type Gpu, type Target } from 'vgpu';
import { createStableFluids } from '../stable-fluids';
import shader from './dye.wgsl';

export const TIME = 0;
export async function createFluidPicture(gpu: Gpu) {
  const size = 256;
  const initial = new Float32Array(4*size*size);
  for (let i=0;i<size*size;i++) {
    const x = i%size-128, y = Math.floor(i/size)-128;
    let u=0, v=0;
    for (const [cx,cy,strength] of [[-50,8,1],[38,-7,-1],[88,15,1],[-104,-14,-1]] as const) {
      const a=x-cx,b=y-cy;
      const w=strength*2400/(130+a*a+b*b);
      u-=w*b; v+=w*a;
    }
    const t = y+9*Math.sin(x*0.061);
    const dye = Math.exp(-t*t/28)*(0.6+0.25*Math.cos(1.2*t)+0.15*Math.sin(2.7*t));
    initial.set([u,v,dye,0],4*i);
  }
  const solver = await createStableFluids(gpu,{size,initial,iterations:16,confinement:1.5});
  const view = effect(gpu,shader,{set:{field:solver.state}});
  let last=0;
  return {
    encode(frame:Frame,output:Target,time:number) {
      solver.encode(frame,Math.max(0.001,Math.min(0.035,time-last)));
      last=time;
      view.set({screen:{size:[...output.size],cells:size,pad:0}});
      frame.pass(output,view);
    },
    dispose() {view.dispose();solver.dispose();},
  };
}
