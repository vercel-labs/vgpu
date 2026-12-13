import { expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { reference } from './reference';
import { createSubpixelMorphologicalAa } from './subpixel-morphological-aa';

import { createHash } from 'node:crypto';
import { subpixelMorphologicalArea, subpixelMorphologicalSearch } from './tables';

it('matches the exact lookup bytes in the licensed headers', () => {
  const hash = (s: string) => createHash('sha256').update(Buffer.from(s,'base64')).digest('hex');
  expect(hash(subpixelMorphologicalArea)).toBe('35065cef2a02cabcad711d6bf430239ae64e27d71c4e4fa06f29cce2c992f0d2');
  expect(hash(subpixelMorphologicalSearch)).toBe('3694eae5e9d44b8ebb4415a13f8c7b94dc08a2fc86658434d771c4610fe5744d');
});

const copyShader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
    return textureLoad(src,vec2i(p.xy),0);
  }`);
const patterns = {
  horizontal: (_x: number,y: number) => +(y >= 12),
  vertical: (x: number) => +(x >= 12),
  diagonal: (x: number,y: number) => +(x >= y * 0.6 + 3),
  stair: (x: number,y: number) => +(y >= 3 + Math.floor(x / 5)),
  dimStair: (x: number,y: number) => y >= 3 + Math.floor(x / 5) ? 0.09 : 0,
  corner: (x: number,y: number) => +(x > 8 && y > 7),
  rising: (x: number,y: number) => +(x + y >= 22),
  falling: (x: number,y: number) => +(x >= y),
  masked: (x: number,y: number) => x < 8 ? 1 : x === 8 && y > 7 ? 0.36 : 0,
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
      const size = [32,24] as const;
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
      const aa = createSubpixelMorphologicalAa(gpu,{ size });
      expect(() => aa.resize([0,1])).toThrow(/size/);
      frame(gpu,f => {
        f.pass(input,copy);
        expect(() => aa.encode(f,input,input)).toThrow(/output/);
        aa.encode(f,input,out);
      });
      const pixels = await out.color.readFloats({ region:'all', mipLevel:0 });
      const expected = reference(width,height,data);
      const error = Math.max(...expected.map((v,i) => Math.abs(v-pixels[i]!)));
      if (['diagonal','rising','falling','stair'].includes(name)) {
        expect(pixels.some(v => v > 0 && v < 1)).toBe(true);
      }
      console.log(name,error);
      expect(error).toBeLessThan(0.0045);
      aa.dispose();
      aa.dispose();
    } finally {
      gpu.dispose();
    }
  });
}
