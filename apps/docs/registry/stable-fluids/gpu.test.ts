import {expect,it} from 'vitest';
import {frame,init} from 'vgpu/node';
import {createStableFluids} from './stable-fluids';
import {stableFluidsReference} from './reference';

function rms(values:ArrayLike<number>) {return Math.sqrt(Array.from(values).reduce((s,x)=>s+x*x,0)/values.length);}
function divergence(a:Float32Array,n:number) {
  return rms(Array.from({length:n*n},(_,i)=>a[4*i]!-a[4*(i%n ? i-1 : i+n-1)]!+a[4*i+1]!-a[4*((i+n*n-n)%(n*n))+1]!));
}

it('agrees with doubles and removes divergent motion with confinement', async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e));});
  try {
    const size=13;
    let seed=29;
    const initial=Float32Array.from({length:4*size*size},()=>2*(seed=seed*16807%2147483647)/2147483647-1);
    const options={size,initial,viscosity:0.45,confinement:2,iterations:121};
    const fluid=await createStableFluids(gpu,options);
    expect(()=>fluid.set({viscosity:0,confinement:-1})).toThrow('confinement');
    const ref=stableFluidsReference(initial,size,0.08,0.45,2,121);
    frame(gpu,f=>fluid.encode(f,0.08));
    const a=new Float32Array(await fluid.state.read());
    const error=Math.max(...a.map((x,i)=>Math.abs(x-ref.state[i]!)));
    const before=rms(ref.div),after=divergence(a,size);
    console.log({before,after,error});
    expect(error).toBeLessThan(0.00002);
    expect(after).toBeLessThan(0.005*before);
    fluid.reset();
    expect(new Float32Array(await fluid.state.read())).toEqual(initial);
    fluid.dispose();
  } finally {gpu.dispose();}
});

it('tracks Taylor–Green decay and transports dye across a periodic seam',async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e));});
  try {
    const size=32, k=2*Math.PI/size, dt=0.05, steps=20, viscosity=1;
    for (const vortex of [true,false]) {
      const initial=new Float32Array(4*size*size);
      for(let i=0;i<size*size;i++) {
        // Face samples: backward differences meet at the pressure cell centre.
        const x=i%size, y=Math.floor(i/size);
        initial.set(vortex ? [Math.sin(k*(x+0.5))*Math.cos(k*y),-Math.cos(k*x)*Math.sin(k*(y+0.5)),0,0]
          : [3.25,-1.5,Number(x>=29 && y<7),0],4*i);
      }
      const fluid=await createStableFluids(gpu,{size,initial,viscosity,iterations:80});
      for(let i=0;i<steps;i++) frame(gpu,f=>fluid.encode(f,dt));
      const a=new Float32Array(await fluid.state.read());
      if (vortex) {
        const decay=Math.exp(-2*viscosity*k*k*steps*dt);
        const relative=rms(a.map((v,i)=>v-initial[i]!*decay))/(decay*rms(initial));
        console.log({decay,relative});
        expect(relative).toBeLessThan(0.04);
      } else {
        const mass=a.reduce((s,x,i)=>i%4===2?s+x:s,0);
        console.log({mass});
        expect(Math.abs(mass/21-1)).toBeLessThan(0.001);
        expect(a[2]).toBeGreaterThan(0);
      }
      fluid.dispose();
    }
  } finally {gpu.dispose();}
});
