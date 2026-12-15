import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types. `picture.ts` imports
// `.wgsl` files, which Node cannot load, so it is bundled first.
const { importBundled } = (await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const { createNishitaView } = (await importBundled(
  new URL('./view.ts', import.meta.url), 'nishita-demo',
)) as typeof import('./view');

const WIDTH = 960;
const HEIGHT = 540;
const FRAMES = 120;
const WARMUP_FRAMES = 10;

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function adapterName(device: GPUDevice): string {
  const info = (device as GPUDevice & { adapterInfo?: Record<string, string> }).adapterInfo;
  if (!info) return 'unknown';
  const parts = [info.vendor, info.architecture, info.device, info.description].filter(Boolean);
  return parts.length ? parts.join(' ') : 'unknown';
}

const gpu = await init();
try {
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba8unorm', label: 'nishita-demo-output' });
  const view = await createNishitaView(gpu, output);
  try {
    const timings: number[] = [];
    for (let i = -WARMUP_FRAMES; i < FRAMES; i++) {
      const start = performance.now();
      frame(gpu, (current) => view.encode(current, output, i / 60));
      await gpu.settled();
      if (i >= 0) timings.push(performance.now() - start);
    }
    console.log(`median frame ms (wall, including submit and settle): ${median(timings).toFixed(3)}`);
    console.log(`adapter: ${adapterName(gpu.gpu)}`);
    frame(gpu, (current) => view.encode(current, output, 0));
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(path.join(outputDir, 'nishita.png'), PNG.sync.write(png));
  } finally { view.dispose(); }
} finally { gpu.dispose(); }
