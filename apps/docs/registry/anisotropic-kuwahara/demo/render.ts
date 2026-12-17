import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createPicture }: typeof import('./picture') = await importBundled(
  new URL('./picture.ts', import.meta.url), 'anisotropic-kuwahara-demo',
);
const dir = process.argv[2]!;
mkdirSync(dir, { recursive: true });
const gpu = await init();
try {
  const output = target(gpu, { size: [1280, 720], format: 'rgba8unorm' });
  const view = await createPicture(gpu, output);
  const times: number[] = [];
  for (let i = -10; i < 61; i++) {
    const start = performance.now();
    frame(gpu, current => view.encode(current, output, 0));
    await gpu.settled();
    if (i >= 0) times.push(performance.now() - start);
  }
  console.log('Median encode to settled (ms):', times.sort((a, b) => a - b)[30]);
  const png = new PNG({ width: 1280, height: 720 });
  png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
  writeFileSync(join(dir, 'anisotropic-kuwahara.png'), PNG.sync.write(png));
  view.dispose();
} finally {
  gpu.dispose();
}
