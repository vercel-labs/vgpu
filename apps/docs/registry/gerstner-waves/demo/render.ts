/**
 * Headless render of the Gerstner particle ocean.
 *
 *   node apps/docs/registry/gerstner-waves/demo/render.ts <output-dir>
 *
 * Writes `particles-t0.0s.png` and `particles-t1.5s.png` (1280 x 720) to <output-dir>, then prints
 * the median frame time over 120 frames and the adapter name:
 *
 *   median frame ms: <n>
 *   adapter: <name>
 *
 * The frame time is wall-clock milliseconds from encoding one frame to the GPU finishing it
 * (`gpu.settled()`), so it includes submit latency; it is not a GPU timestamp.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { init } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types. `picture.ts` imports a
// `.wgsl` file, which Node cannot load, so it is bundled first.
const { importBundled } = (await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const { createParticleSea, createParticleTarget } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'gerstner-waves-demo',
)) as typeof import('./picture');

const WIDTH = 1280;
const HEIGHT = 720;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAPTURE_TIMES = [0, 1.5];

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
  const output = createParticleTarget(gpu, [WIDTH, HEIGHT]);
  const sea = createParticleSea(gpu, WIDTH / HEIGHT);

  mkdirSync(outputDir, { recursive: true });
  for (const time of CAPTURE_TIMES) {
    sea.render(output, time);
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, `particles-t${time.toFixed(1)}s.png`);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  const durations: number[] = [];
  for (let frame = 0; frame < WARMUP_FRAMES + FRAMES; frame++) {
    const time = frame / 60;
    const start = performance.now();
    sea.render(output, time);
    await gpu.settled();
    if (frame >= WARMUP_FRAMES) durations.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(durations).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
  sea.dispose();
} finally {
  gpu.dispose();
}
