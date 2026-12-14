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
    const options={size,initial,viscosity:0.45,confinement:2,iterations:121,cycles:6};
    const fluid=await createStableFluids(gpu,options);
    expect(()=>fluid.set({viscosity:0,confinement:-1})).toThrow('confinement');
    const ref=stableFluidsReference(initial,size,0.08,0.45,2);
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

for (const size of [512,1024]) {
  it(`projects smooth modes at ${size}² on the first default step`, async ctx=>{
    const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e;return ctx.skip(String(e));});
    try {
      const initial=new Float32Array(4*size*size), k=2*Math.PI/size;
      for(let i=0;i<size*size;i++) {
        const x=k*(i%size),y=k*Math.floor(i/size);
        initial[4*i]=Math.sin(x)+0.3*Math.cos(3*x+y)+0.2*Math.sin(5*x);
        initial[4*i+1]=Math.cos(y)+0.5*Math.sin(2*y-x)+0.25*Math.cos(4*y);
      }
      const fluid=await createStableFluids(gpu,{size,initial});
      frame(gpu,f=>fluid.encode(f,1e-6));
      const a=new Float32Array(await fluid.state.read());
      const before=divergence(initial,size),after=divergence(a,size);
      console.log({size,before,after,ratio:after/before});
      expect(after/before).toBeLessThan(0.01);
      fluid.dispose();
    } finally {gpu.dispose();}
  },60000);
}

it('distinguishes inviscid and viscous Taylor–Green decay on a 512² lattice',async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e;return ctx.skip(String(e));});
  try {
    const size=512, k=2*Math.PI*8/size;
    const initial=new Float32Array(4*size*size);
    for(let i=0;i<size*size;i++) {
      const x=i%size,y=Math.floor(i/size);
      initial[4*i]=Math.sin(k*(x+0.5))*Math.cos(k*y);
      initial[4*i+1]=-Math.cos(k*x)*Math.sin(k*(y+0.5));
    }
    for(const viscosity of [0,2]) {
      const fluid=await createStableFluids(gpu,{size,initial,viscosity});
      for(let i=0;i<10;i++) frame(gpu,f=>fluid.encode(f,0.1));
      const a=new Float32Array(await fluid.state.read());
      const decay=Math.exp(-2*viscosity*k*k);
      const relative=rms(a.map((x,i)=>x-initial[i]!*decay))/(decay*rms(initial));
      console.log({size,viscosity,decay,relative});
      expect(relative).toBeLessThan(0.009);
      fluid.dispose();
    }
  } finally {gpu.dispose();}
},120000);

it('resolves implicit shear diffusion at moderate and large viscosity without advection',async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e;return ctx.skip(String(e));});
  try {
    const size=32,k=Math.PI/4;
    const initial=new Float32Array(4*size*size);
    for(let i=0;i<size*size;i++) initial[i*4]=Math.sin(k*Math.floor(i/size));
    for(const a of [0.4,2]) {
      const fluid=await createStableFluids(gpu,{size,initial,viscosity:10*a,diffusionIterations:a===2?undefined:10});
      frame(gpu,f=>fluid.encode(f,0.1));
      const data=new Float32Array(await fluid.state.read());
      const exact=1/(1+2*a*(1-Math.cos(k)));
      expect(data[8*size]).toBeCloseTo(exact,a===2?5:3);
      fluid.dispose();
    }
  } finally {gpu.dispose();}
});

it('applies one periodic dye and force impulse and rejects invalid changes atomically',async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e;return ctx.skip(String(e));});
  try {
    const fluid=await createStableFluids(gpu,{size:16});
    const impulse={position:[0,0],radius:2,force:[3,0],dye:1} as const;
    fluid.splat(impulse);
    expect(()=>fluid.splat({...impulse,radius:-1})).toThrow('radius');
    for(let k=0;k<2;k++) {
      frame(gpu,f=>fluid.encode(f,1e-6));
      const field=new Float32Array(await fluid.state.read());
      expect(field[2]).toBeCloseTo(1,4);
      expect(field[62]).toBeCloseTo(Math.exp(-1/8),4);
      expect(field[0]).toBeGreaterThan(0.1);
    }
    fluid.splat(impulse);
    fluid.reset();
    frame(gpu,f=>fluid.encode(f,1e-6));
    expect(new Float32Array(await fluid.state.read()).every(x=>x===0)).toBe(true);
    fluid.dispose();
  } finally {gpu.dispose();}
});

it('keeps confinement finite in the far tail of a moving Gaussian impulse',async ctx=>{
  const gpu=await init().catch(e=>{if(process.env.VGPU_DOCKER_TEST) throw e;return ctx.skip(String(e));});
  try {
    const fluid=await createStableFluids(gpu,{size:128,cycles:1,confinement:1.2});
    for(let i=0;i<16;i++) {
      fluid.splat({position:[90-i/3,96],radius:3.8,force:[0.6,1.2],dye:0.09});
      frame(gpu,f=>fluid.encode(f,1/30));
    }
    const values=new Float32Array(await fluid.state.read());
    expect(values.findIndex(v=>!Number.isFinite(v))).toBe(-1);
    fluid.dispose();
  } finally {gpu.dispose();}
});
