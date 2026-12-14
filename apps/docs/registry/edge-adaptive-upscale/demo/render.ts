import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createView } = await importBundled(new URL('./picture.ts', import.meta.url), 'edge-adaptive-upscale') as typeof import('./picture');
const gpu = await init();
try {
  const output = target(gpu, { size: [1280,720], format: 'rgba8unorm' });
  const view = await createView(gpu, output);
  frame(gpu, f => view.encode(f, output));
  const png = new PNG({ width: 1280, height: 720 });
  png.data.set(await output.color.read({ region: 'all', mipLevel: 0 }));
  const folder = process.argv[2]!;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'edge-adaptive-upscale.card.png'), PNG.sync.write(png));
  const samples: number[] = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    frame(gpu, view.resolve);
    await gpu.settled();
    if (i >= 10) samples.push(performance.now() - start);
  }
  samples.sort((a,b) => a-b);
  console.log('720p median encode to completion ms', (samples[49]! + samples[50]!) / 2, gpu.gpu.adapterInfo?.description);
  view.dispose();

  const size = [2560,1440] as const;
  const high = target(gpu,{ size, format:'rgba8unorm' });
  const native = target(gpu,{ size, format:'rgba8unorm' });
  const proof = await createView(gpu,high);
  frame(gpu,f => proof.encode(f,high));
  frame(gpu,f => proof.scene(f,native,0));
  const read = (t: typeof high) => t.color.read({ region:'all', mipLevel:0 });
  const [source,truth,result] = await Promise.all([read(proof.input),read(native),read(high)]);
  function tap(x: number,y: number,c: number) {
    const i = Math.min(1279,Math.max(0,x)) + Math.min(719,Math.max(0,y))*1280;
    return source[4*i+c]!;
  }
  let adaptive = 0;
  let bilinear = 0;
  const strip = new PNG({ width: 1200,height:400 });
  for (let y = 0; y < 1440; y++) {
    for (let x = 0; x < 2560; x++) {
      const u = (x+0.5)/2-0.5;
      const v = (y+0.5)/2-0.5;
      const a = Math.floor(u);
      const b = Math.floor(v);
      for (let c = 0; c < 3; c++) {
        const i = 4*(2560*y+x)+c;
        const top = (1-u+a)*tap(a,b,c)+(u-a)*tap(a+1,b,c);
        const bottom = (1-u+a)*tap(a,b+1,c)+(u-a)*tap(a+1,b+1,c);
        const linear = Math.round((1-v+b)*top+(v-b)*bottom);
        adaptive += (truth[i]!-result[i]!)**2;
        bilinear += (truth[i]!-linear)**2;
        if (x >= 960 && x < 1360 && y >= 460 && y < 860) {
          const dest = 4*((y-460)*1200+x-960);
          for (const [j,value] of [linear,result[i]!,truth[i]!].entries()) {
            strip.data[dest+1600*j+c] = value;
            strip.data[dest+1600*j+3] = 255;
          }
        }
      }
    }
  }
  const rmse = (sum: number) => Math.sqrt(sum/(2560*1440*3))/255;
  console.log('1440p RGB RMSE adaptive, bilinear',rmse(adaptive),rmse(bilinear));
  writeFileSync(join(folder,'bilinear-adaptive-native.png'),PNG.sync.write(strip));
  samples.length = 0;
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    frame(gpu,proof.resolve);
    await gpu.settled();
    if (i >= 10) samples.push(performance.now()-start);
  }
  samples.sort((a,b) => a-b);
  console.log('1440p median encode to completion ms', (samples[49]! + samples[50]!) / 2);
  proof.dispose();
} finally {
  gpu.dispose();
}
