import { expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { reference } from './reference';
import { createEdgeAdaptiveSharpen, createEdgeAdaptiveUpscale } from './edge-adaptive-upscale';

const copyShader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
    return textureLoad(src,vec2i(p.xy),0);
  }`);
const patterns = {
  flat: (_x: number,_y: number) => 0.4,
  slanted: (x: number,y: number) => +(x > y*0.6),
  texture: (x: number,y: number) => 0.5 + 0.34*Math.sin(0.43*x+0.71*y),
};
for (const [name, sample] of Object.entries(patterns)) {
  it(`compares ${name} against double precision`, async ctx => {
    const gpu = await init().catch(error => {
      if (process.env.VGPU_DOCKER_TEST) throw error;
      return ctx.skip(String(error));
    });
    try {
      const size = [16,12] as const;
      const [width,height] = size;
      const data = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const v = Math.round(255 * sample(i % width,Math.floor(i / width)));
        data.set(name === 'texture' ? [v,255-v,60+Math.floor(i/2),255] : [v,v,v,255], i * 4);
      }
      const src = texture(gpu,{ kind:'2d', size, format:'rgba8unorm', usage:['copy_dst','texture_binding'] });
      gpu.gpu.queue.writeTexture({ texture: src.gpu },data,{ bytesPerRow: width * 4 },{ width,height });
      const input = target(gpu,{ size, format:'rgba8unorm' });
      const dest = [29,24] as const;
      const out = target(gpu,{ size:dest, format:'rgba16float' });
      const copy = effect(gpu,copyShader,{ set:{ src } });
      const aa = createEdgeAdaptiveUpscale(gpu,{ size:dest });
      expect(() => aa.set({ strength:NaN })).toThrow(/strength/);
      expect(() => aa.resize([3.5,1])).toThrow(/size/);
      frame(gpu,f => {
        f.pass(input,copy);
        expect(() => aa.encode(f,input,input)).toThrow(/output/);
        aa.encode(f,input,out);
      });
      const pixels = await out.color.readFloats({ region:'all', mipLevel:0 });
      const expected = reference(data,width,height,dest[0],dest[1],0.5);
      const error = Math.max(...expected.map((v,i) => Math.abs(v-pixels[i]!)));
      console.log(name,error);
      expect(error).toBeLessThan(0.003);
      aa.dispose();
      aa.dispose();
    } finally {
      gpu.dispose();
    }
  });
}

it('sharpens without reconstruction and preserves input at zero strength', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const size = [3,3] as const;
    const source = texture(gpu,{ kind:'2d',size,format:'rgba8unorm',usage:['copy_dst','texture_binding'] });
    const data = new Uint8Array(36).fill(128);
    for (let i = 3; i < 36; i += 4) data[i] = 255;
    data.fill(153,16,19);
    gpu.gpu.queue.writeTexture({texture:source.gpu},data,{bytesPerRow:12},{width:3,height:3});
    const copy = effect(gpu,copyShader,{ set:{src:source} });
    const input = target(gpu,{size,format:'rgba8unorm'});
    const output = target(gpu,{size,format:'rgba8unorm'});
    const sharp = createEdgeAdaptiveSharpen(gpu);
    expect(() => sharp.set({strength:1.1})).toThrow(/strength/);
    frame(gpu,f => {
      f.pass(input,copy);
      expect(() => sharp.encode(f,input,input)).toThrow(/output/);
      sharp.encode(f,input,output);
    });
    const read = () => output.color.read({region:'all',mipLevel:0});
    expect((await read())[16]).toBe(168);
    sharp.set({strength:0});
    frame(gpu,f => sharp.encode(f,input,output));
    expect(Array.from(await read())).toEqual(Array.from(data));
    sharp.dispose();
    sharp.dispose();
  } finally { gpu.dispose(); }
});
