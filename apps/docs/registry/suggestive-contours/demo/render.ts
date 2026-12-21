import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { init, frame, target } from 'vgpu/node';
const { importBundled } = await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
);
const { createView } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'suggestive-contours-demo'
)) as typeof import('./picture');
const dir = process.argv[2];
if (!dir) throw new Error('Expected output directory');
mkdirSync(dir, { recursive: true });
const gpu = await init();
try {
  const output = target(gpu, { size: [1280, 720], format: 'rgba8unorm' });
  const view = await createView(gpu, output);
  try {
    const times: number[] = [];
    for (let i = -10; i < 120; i++) {
      const start = performance.now();
      frame(gpu, (f) => view.encode(f, output, i / 60));
      await gpu.settled();
      if (i >= 0) times.push(performance.now() - start);
      if (i === 0) {
        const png = new PNG({ width: 1280, height: 720 });
        png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
        writeFileSync(join(dir, 'ring.png'), PNG.sync.write(png));
      }
    }
    times.sort((a, b) => a - b);
    console.log(
      'median settled frame ms:',
      (times[59] + times[60]) / 2,
      gpu.gpu.adapterInfo?.description
    );
  } finally {
    view.dispose();
  }
} finally {
  gpu.dispose();
}
