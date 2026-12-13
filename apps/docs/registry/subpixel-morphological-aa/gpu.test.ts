import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import detect from './passes/edges.wgsl';
import estimate from './passes/weights.wgsl';
import blend from './passes/blend.wgsl';
import { expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { reference } from './reference';
import { createSubpixelMorphologicalAa, createSubpixelMorphologicalTables } from './subpixel-morphological-aa';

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
  crossAxis: (x: number,y: number) => x < 10 ? 1 : y < 7 && x === 11 ? 0.36 : 0,
  tiedCorner: (x: number,y: number) => +(x >= 10 && x <= 14 && y >= 8 && (x < 14 || y === 8)),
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

it('binds standalone tables and checks a 256×144 unfiltered street crop', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    // Original rendered marquee, without AA. Use the published six-neighbour
    // test directly here, independent of reference.ts and its span search.
    const { data,width,height } = PNG.sync.read(readFileSync(new URL('./fixture.png',import.meta.url)));
    const size = [width,height] as const;
    const src = texture(gpu,{ kind:'2d', size, format:'rgba8unorm', usage:['copy_dst','texture_binding'] });
    gpu.gpu.queue.writeTexture({ texture:src.gpu },Uint8Array.from(data),{ bytesPerRow:width*4 },{ width,height });
    const edges = target(gpu,{ size, format:'rgba8unorm' });
    const weights = target(gpu,{ size, format:'rgba8unorm' });
    const output = target(gpu,{ size, format:'rgba16float' });
    const tables = createSubpixelMorphologicalTables(gpu);
    const first = effect(gpu,detect,{ set:{ src } });
    const second = effect(gpu,estimate,{ set:{ edges, area:tables.area, search:tables.search } });
    const third = effect(gpu,blend,{ set:{ src,weights } });
    frame(gpu,f => {
      f.pass(edges,first);
      f.pass(weights,second);
      f.pass(output,third);
    });
    const mask = await edges.color.read({ mipLevel:0,region:'all' });
    const luma = (i: number) => (2126*data[4*i]! + 7152*data[4*i+1]! + 722*data[4*i+2]!)/2550000;
    let wrong = 0;
    for (let y = 2; y < height-1; y++) {
      for (let x = 2; x < width-1; x++) {
        const i = y*width+x;
        const differences = [-1,-width,1,width].map(offset => Math.abs(luma(i)-luma(i+offset)));
        const max = Math.max(...differences,Math.abs(luma(i-1)-luma(i-2)),Math.abs(luma(i-width)-luma(i-2*width)));
        for (const axis of [0,1]) {
          const delta = differences[1-axis]!;
          const minimum = Math.max(max/2,0.1);
          // Exclude only threshold ties where float32 rounding decides direction.
          if (Math.abs(delta-minimum)>1e-6 && (delta>=minimum) !== Boolean(mask[4*i+axis])) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
    const result = await output.color.readFloats({ mipLevel:0,region:'all' });
    const expected = reference(width,height,data);
    const rmse = Math.sqrt(expected.reduce((sum,v,i) => sum+(v-result[i]!)**2,0)/(3*width*height));
    console.log('street RGB RMSE',rmse);
    expect(rmse).toBeLessThan(0.001);
    tables.dispose();
    tables.dispose();
  } finally { gpu.dispose(); }
});
