import { expect, it } from 'vitest';
import { frame, init } from 'vgpu/node';
import { createVirtualPipeErosion, virtualPipeInitial, virtualPipeStepCpu } from './erosion';

it('matches scatter transport, conserves closed budgets and carves a slope', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const size = 32;
  const initial = new Float32Array(size*size*4);
  for (let i=0; i<size*size; i++) {
    initial[4*i] = 4 - Math.floor(i/size)*0.1 + 0.2*Math.cos(i*2.71);
    initial[4*i+1] = 0.1+(i%7)/10;
    initial[4*i+2] = (i%13)/500;
  }
  const sim = await createVirtualPipeErosion(gpu,{size,initial});
  const step = (count: number) => frame(gpu,f => { for (let j=0; j<count; j++) sim.encode(f,0.05); });
  const read = async () => new Float32Array(await sim.state.read());
  try {
    expect(() => sim.set({rain:0.9,evaporation:-1})).toThrow(/evaporation/);
    const a = virtualPipeStepCpu(size,Float64Array.from(initial),new Float64Array(initial.length),0.05);
    sim.set({rain:0.03,evaporation:0.2});
    step(1);
    const ref = virtualPipeStepCpu(size,Float64Array.from(initial),new Float64Array(initial.length),0.05,0.03,0.2);
    const got = await read();
    expect(Math.max(...got.map((x,i) => Math.abs(x-ref.state[i]!)))).toBeLessThan(2e-6);
    sim.reset(); sim.set({rain:0,evaporation:0}); step(1);
    const closed = await read();
    expect(Math.max(...closed.map((x,i) => Math.abs(x-a.state[i]!)))).toBeLessThan(2e-6);
    step(99);
    const end = await read();
    for (const lanes of [[1],[0,2]]) {
      const sum = (data: Float32Array) => data.reduce((s,x,i) => lanes.includes(i%4) ? s+x : s,0);
      const error = Math.abs(sum(end)/sum(initial)-1);
      console.log('proof:',lanes,error);
      expect(error).toBeLessThan(1e-5);
    }
    sim.reset();
    const material = {capacity:0.31,dissolve:0.27,deposit:2.1,minTilt:0.12,depthRamp:0.6};
    sim.set(material);
    for (const name of Object.keys(material)) {
      expect(() => sim.set({rain:0.9,[name]:-1})).toThrow(name);
    }
    step(1);
    const tuned = virtualPipeStepCpu(size,Float64Array.from(initial),new Float64Array(initial.length),0.05,0,0,material);
    expect(Math.max(...(await read()).map((x,i) => Math.abs(x-tuned.state[i]!)))).toBeLessThan(2e-6);
    sim.dispose();
    initial.fill(0);
    for (let i=0;i<size*size;i++) initial[i*4] = 4 - Math.floor(i/size)*0.1;
    initial[(size*2+16)*4+3] = 1;
    const channel = await createVirtualPipeErosion(gpu,{size,initial});
    try {
      frame(gpu,f => { for (let i=0;i<120;i++) channel.encode(f,0.05); });
      const result = new Float32Array(await channel.state.read());
      const cut = (x:number) => [5,6,7,8,9].reduce((s,y) => s+initial[(size*y+x)*4]!-result[(size*y+x)*4]!,0)/5;
      console.log('proof: cut',cut(16),cut(8));
      expect(cut(16)).toBeGreaterThan(cut(8)+0.01);
    } finally { channel.dispose(); }
  } finally { sim.dispose(); gpu.dispose(); }
});

it('packs independent fields and suppresses thin-film erosion on a 10% grade', async ctx => {
  const size=16;
  const bed=Float32Array.from({length:size**2},(_,i) => 2-Math.floor(i/size)*0.1);
  expect(() => virtualPipeInitial(size,{bed,source:[0]})).toThrow(/source/);
  const initial=virtualPipeInitial(size,{bed});
  expect([...initial.slice(0,4)]).toEqual([2,0,0,0]);
  const gpu=await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const sim=await createVirtualPipeErosion(gpu,{size,initial});
    const cut=async (depthRamp: number) => {
      sim.reset();
      sim.set({rain:0.01,depthRamp});
      frame(gpu,f=>sim.encode(f,0.1));
      const data=new Float32Array(await sim.state.read());
      return Math.max(...bed.map((b,i)=>b-data[4*i]!));
    };
    const raw=await cut(0), limited=await cut(0.1);
    console.log('proof: film', raw, limited);
    expect(raw).toBeGreaterThan(0.01);
    expect(limited).toBeLessThan(raw*0.025);
    sim.dispose();
  } finally { gpu.dispose(); }
});
