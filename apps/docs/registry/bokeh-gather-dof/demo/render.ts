import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createPicture } = await importBundled(new URL('./picture.ts', import.meta.url), 'bokeh-demo') as typeof import('./picture');
const dir = process.argv[2] ?? '.context/bokeh';
mkdirSync(dir, { recursive: true });
const gpu = await init();
try {
  const output = target(gpu, { size: [1280, 720], format: 'rgba8unorm' });
  for (const aperture of [2, 5.6, 16]) {
    const picture = await createPicture(gpu, output, aperture);
    frame(gpu, f => picture.encode(f, output, 0));
    const png = new PNG({ width: 1280, height: 720 });
    png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
    writeFileSync(join(dir, `f${aperture}.png`), PNG.sync.write(png));
    picture.dispose();
  }
} finally { gpu.dispose(); }
