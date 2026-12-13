import { expect, it } from 'vitest';
import { effect, frame, init, storage, target } from 'vgpu/node';
import { glyphBuffers, type GlyphCurve } from './quadratic-glyph-coverage';
import { alphabet } from './demo/alphabet';
import shader from './demo/glyph.wgsl';
import { reference } from './reference';

// Independent area oracle: flatten each segment, intersect horizontal scan
// lines with the resulting polygon, then count covered subpixel centres.
function area(shape: GlyphCurve[], x: number, y: number, scale: number) {
  const samples = 16;
  let covered = 0;
  for (let row = 0; row < samples; row++) {
    const scan = y + ((row + 0.5) / samples - 0.5) / scale;
    const winding = new Int32Array(samples);
    for (const [x0,y0,x1,y1,x2,y2] of shape) {
      if (scan < Math.min(y0,y1,y2) || scan > Math.max(y0,y1,y2)) continue;
      let ax = x0, ay = y0;
      for (let i = 1; i <= 32; i++) {
        const t = i / 32, s = 1 - t;
        const bx = s*s*x0 + 2*s*t*x1 + t*t*x2;
        const by = s*s*y0 + 2*s*t*y1 + t*t*y2;
        if ((ay > scan) !== (by > scan)) {
          const cross = ax + (scan-ay)*(bx-ax)/(by-ay);
          for (let j = 0; j < samples; j++) {
            if (x + ((j+0.5)/samples-0.5)/scale < cross) {
              winding[j] = winding[j]! + Math.sign(by-ay);
            }
          }
        }
        ax = bx;
        ay = by;
      }
    }
    for (const value of winding) if (value !== 0) covered++;
  }
  return covered / (samples * samples);
}

it('keeps tangent columns clear across the alphabet at 8 px/em', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const scale = 8;
    let worst = 0, streaks = 0, mismatches = 0;
    for (const shape of Object.values(alphabet)) {
      const data = glyphBuffers(shape);
      const {bounds,count} = data;
      const [left,bottom,right,top] = bounds;
      const width = Math.ceil((right-left)*scale)+4;
      const height = Math.ceil((top-bottom)*scale)+4;
      const size = [width,height] as const;
      const centre = [(left+right)/2,(bottom+top)/2] as const;
      const curves = storage(gpu,data.curves.byteLength,'read');
      const bands = storage(gpu,data.bands.byteLength,'read');
      curves.write(data.curves);
      bands.write(data.bands);
      const output = target(gpu,{size,format:'rgba16float'});
      const draw = effect(gpu,shader,{set:{curves,bands,view:{bounds,count,size,centre,scale}}});
      frame(gpu,f => f.pass(output,draw));
      const pixels = await output.color.readFloats({mipLevel:0,region:'all'});
      draw.dispose();
      for (let i = 0; i < width*height; i++) {
        const x = (i%width+0.5-width/2)/scale + centre[0];
        const y = (height/2-Math.floor(i/width)-0.5)/scale + centre[1];
        const value = pixels[4*i]!;
        const expected = area(shape,x,y,scale);
        worst = Math.max(worst,Math.abs(value-expected));
        // A finite area sampler can miss slivers, but a pixel wholly
        // outside the control hull must not receive any winding at all.
        const margin = 0.5 / scale;
        const outside = x < left-margin || x > right+margin || y < bottom-margin || y > top+margin;
        if (outside && value > 0.001) streaks++;
        if (Math.abs(value-reference(shape,x,y,scale)) > 0.002) mismatches++;
      }
    }
    console.log({worst,streaks,mismatches});
    expect(streaks).toBe(0);
    expect(worst).toBeLessThan(0.28);
    expect(mismatches).toBe(0);
  } finally { gpu.dispose(); }
}, 60000);
