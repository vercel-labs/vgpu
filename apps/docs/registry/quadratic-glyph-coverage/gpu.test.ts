import { expect, it } from 'vitest';
import { effect, frame, init, storage, target } from 'vgpu/node';
import { glyphBuffers, type GlyphCurve } from './quadratic-glyph-coverage';
import { reference } from './reference';
import shader from './demo/glyph.wgsl';
import { outline } from './demo/outline';

function square(a:number,b:number): GlyphCurve[] {
  const m = (a+b)/2;
  return [[a,a,m,a,b,a],[b,a,b,m,b,b],[b,b,m,b,a,b],[a,b,a,m,a,a]];
}

it('rejects bad bands and non-finite control coordinates', () => {
  expect(() => glyphBuffers(outline,17)).toThrow(/count/);
  expect(() => glyphBuffers(square(0,NaN))).toThrow(/curves/);
  expect(() => glyphBuffers([])).toThrow(/curves/);
  expect(() => glyphBuffers(square(1,1))).toThrow(/extent/);
});

it('keeps joins in both adjacent bands and expands candidates for offset rays', () => {
  const shape = [...square(0,0.5), ...square(0.75,1)];
  const ids = (pad: number, header = 0) => {
    const { bands } = glyphBuffers(shape,2,pad);
    const start = bands[header]!;
    return Array.from(bands.slice(start, start + bands[header+1]!));
  };
  expect(ids(0)).toContain(2);
  expect(ids(0,2)).toContain(2);
  expect(ids(0)).not.toContain(4);
  expect(ids(0.25)).toContain(4);
  expect(() => ids(-1)).toThrow(/pad/);
  expect(() => ids(NaN)).toThrow(/pad/);
});

it('matches monotone bisection on lines, holes, tangencies and a subpixel miss', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    async function compare(shape:readonly GlyphCurve[], scale:number, count:number, n:number, centre=0) {
      const data = glyphBuffers(shape,count);
      const curves = storage(gpu,data.curves.byteLength,'read');
      const bands = storage(gpu,data.bands.byteLength,'read');
      curves.write(data.curves); bands.write(data.bands);
      const output = target(gpu,{size:[n,n],format:'rgba16float'});
      const view = {bounds:data.bounds,scale,count,size:[n,n],centre:[centre,centre]};
      const draw = effect(gpu,shader,{set:{curves,bands,view}});
      frame(gpu,f => f.pass(output,draw));
      const pixels = await output.color.readFloats({mipLevel:0,region:'all'});
      let worst = 0;
      for (let i=0;i<n*n;i++) {
        const x = (i%n+0.5-n/2)/scale+centre;
        const y = (n/2-Math.floor(i/n)-0.5)/scale+centre;
        worst = Math.max(worst,Math.abs(pixels[4*i]!-reference(shape,x,y,scale)));
      }
      expect(worst).toBeLessThan(0.001);
      draw.dispose();
      return pixels[0];
    }
    expect(await compare(square(0.125,0.375),1,1,1)).toBe(0);
    expect(await compare(square(-0.25,0.25),1,16,1)).toBe(0.5);
    await compare([[0,-1,2,0,0,1],[0,1,-2,0,0,-1]],8,4,21);
    await compare(square(0,1),8,2,21);
    await compare(outline,75,16,64,0.35);
  } finally { gpu.dispose(); }
});
