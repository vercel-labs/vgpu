import { expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { reference } from './reference';
import { createLumaEdgeAa } from './luma-edge-aa';

it('preserves straight steps and leaves 7/9 red on a one-pixel line', () => {
  expect(reference(x => [+(x >= 0),0,0,1],0,0)[0]).toBe(1);
  expect(reference(x => [+(x === 0),0,0,1],0,0)[0]).toBeCloseTo(7/9,10);
});

const copyShader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
    return textureLoad(src,vec2i(p.xy),0);
  }`);
const patterns = {
  fading: (x: number,y: number) => y < 12 ? 0 : [255,201,143,92,47,0][Math.max(0,Math.min(5,x-23))]! / 255,
  long: (x: number,y: number) => +(y >= 7+x/20),
  horizontal: (_x: number,y: number) => +(y >= 12),
  vertical: (x: number) => +(x >= 12),
  diagonal: (x: number,y: number) => +(x >= y * 0.6 + 3),
  line: (x: number) => +(x === 13),
  isolated: (x: number,y: number) => +(x === 10 && y === 11),
  faint: (x: number) => x === 9 ? 0.015 : 0,
  blue: (x: number) => +(x === 12),
};
for (const [name, sample] of Object.entries(patterns)) {
  it(`compares ${name} against double precision`, async ctx => {
    const gpu = await init().catch(error => {
      if (process.env.VGPU_DOCKER_TEST) throw error;
      return ctx.skip(String(error));
    });
    try {
      const size = [64,24] as const;
      const [width,height] = size;
      const data = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const v = Math.round(255 * sample(i % width,Math.floor(i / width)));
        data.set(name === 'blue' ? [0,0,v,255] : [v,v,v,255], i * 4);
      }
      const src = texture(gpu,{ kind:'2d', size, format:'rgba8unorm', usage:['copy_dst','texture_binding'] });
      gpu.gpu.queue.writeTexture({ texture: src.gpu },data,{ bytesPerRow: width * 4 },{ width,height });
      const input = target(gpu,{ size, format:'rgba8unorm' });
      const out = target(gpu,{ size, format:'rgba16float' });
      const copy = effect(gpu,copyShader,{ set:{ src } });
      const aa = createLumaEdgeAa(gpu);
      frame(gpu,f => {
        f.pass(input,copy);
        expect(() => aa.encode(f,input,input)).toThrow(/output/);
        aa.encode(f,input,out);
      });
      const pixels = await out.color.readFloats({ region:'all', mipLevel:0 });
      const read = (x: number,y: number) => {
        const index = 4 * (Math.max(0,Math.min(height-1,y)) * width + Math.max(0,Math.min(width-1,x)));
        return Array.from(data.slice(index,index+4),v => v / 255);
      };
      let error = 0;
      for (let i = 0; i < width * height; i++) {
        const expected = reference(read,i % width,Math.floor(i / width));
        expected.forEach((v,c) => { error = Math.max(error,Math.abs(v - pixels[i*4+c]!)); });
      }
      console.log(name,error);
      expect(error).toBeLessThan(0.001);
      aa.dispose();
      aa.dispose();
    } finally {
      gpu.dispose();
    }
  });
}
