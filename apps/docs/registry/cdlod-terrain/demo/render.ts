import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
);
const { createCdlodView, THUMB_TIME } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'cdlod-terrain-demo'
)) as typeof import('./picture');
const dir = process.argv[2];
if (!dir) throw new Error('usage: node demo/render.ts <output-dir>');
mkdirSync(dir, { recursive: true });
const gpu = await init();
try {
  const output = target(gpu, { size: [1280, 720], format: 'rgba8unorm' });
  const view = await createCdlodView(gpu, output);
  try {
    const times: number[] = [];
    for (let i = -10; i < 120; i++) {
      const start = performance.now();
      frame(gpu, (f) => view.encode(f, output, THUMB_TIME + (i - 119) / 60));
      await gpu.settled();
      if (i >= 0) times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.log(
      '1280×720, median encode to settled (ms):',
      (times[59]! + times[60]!) / 2,
      gpu.gpu.adapterInfo?.description
    );
    const png = new PNG({ width: 1280, height: 720 });
    png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
    writeFileSync(join(dir, 'cdlod-terrain.png'), PNG.sync.write(png));
  } finally {
    view.dispose();
  }
} finally {
  gpu.dispose();
}
