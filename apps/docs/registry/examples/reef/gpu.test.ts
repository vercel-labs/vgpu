import {expect,it} from 'vitest';
import {frame,init} from 'vgpu/node';
import {createReef} from './reef';

it('renders finite, reproducible radiance and advances the scene',async ctx=>{
  const gpu=await init({requiredLimits:{maxStorageBuffersInVertexStage:4}}).catch(error=>{if(process.env.VGPU_DOCKER_TEST) throw error;return ctx.skip(String(error));});
  try {
    const reef=await createReef(gpu,[192,108]);
    async function render(t:number) {
      frame(gpu,f=>reef.encode(f,t,t));
      const pixels=await reef.scene.color.readFloats({mipLevel:0,region:'all'});
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels;
    }
    // The first frame after creation can differ in a couple of half-float ulps (first use of the
    // multisampled and shadow attachments); reproducibility is checked from the second frame on.
    await render(0);
    const a=await render(0),b=await render(0),c=await render(1/30);
    expect(a.every((x,i)=>x===b[i])).toBe(true);
    expect(a.some((x,i)=>x!==c[i])).toBe(true);
    // A single frame misses gradient underflow as the wake crosses the sand.
    for (let i=0;i<16;i++) frame(gpu,f=>reef.encode(f,2+i/30,1/30));
    const wake=await reef.scene.color.readFloats({mipLevel:0,region:'all'});
    expect(wake.every(Number.isFinite)).toBe(true);
    reef.dispose();
  } finally {gpu.dispose();}
},90000);
