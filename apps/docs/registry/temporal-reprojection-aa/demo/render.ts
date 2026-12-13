import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createView } = await importBundled(new URL('./picture.ts', import.meta.url), 'temporal-reprojection-aa') as typeof import('./picture');
const gpu = await init();
try {
  const output = target(gpu, { size: [1280,720], format: 'rgba8unorm' });
  const view = await createView(gpu, output);
  for (let i = 0; i < 16; i++) frame(gpu, f => view.encode(f, output));
  const png = new PNG({ width: 1280, height: 720 });
  png.data.set(await output.color.read({ region: 'all', mipLevel: 0 }));
  const folder = process.argv[2]!;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'temporal-reprojection-aa.card.png'), PNG.sync.write(png));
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
} finally {
  gpu.dispose();
}
