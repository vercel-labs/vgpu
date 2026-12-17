import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createPicture } = await importBundled(new URL('./picture.ts', import.meta.url), 'warm-cool-tone-shading') as typeof import('./picture');
const gpu = await init();
try {
  const output = target(gpu, { size: [1280, 720], format: 'rgba8unorm' });
  const view = await createPicture(gpu);
  frame(gpu, f => view.encode(f, output, 0));
  const png = new PNG({ width: 1280, height: 720 });
  png.data.set(await output.color.read({ region: 'all', mipLevel: 0 }));
  const folder = process.argv[2]!;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'warm-cool-tone-shading.card.png'), PNG.sync.write(png));
  const samples: number[] = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    frame(gpu, f => view.encode(f, output, i / 60));
    await gpu.settled();
    if (i >= 10) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log('720p median encode to completion ms', (samples[49]! + samples[50]!) / 2, gpu.gpu.adapterInfo?.description);
  view.dispose();
} finally {
  gpu.dispose();
}
