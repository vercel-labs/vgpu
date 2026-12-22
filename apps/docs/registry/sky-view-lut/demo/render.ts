/**
 * Headless render of the sky-view LUT atmosphere.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/sky-view-lut/demo/render.ts <output-dir>
 *
 * Renders the sky and the sun disc of `sky.wgsl` for a camera that looks at the horizon towards the
 * sun (vertical field of view 70 degrees, pitched 10 degrees up, so the horizon is in the lower part of the
 * picture), at sun elevations 60, 10 and 2 degrees, into 960 x 540 `rgba8unorm` targets (the shader tone
 * maps with `1 - exp(-exposure * L)` and applies gamma 2.2 itself). Writes `sky-sun-60deg.png`,
 * `sky-sun-10deg.png` and `sky-sun-2deg.png` to <output-dir>, then prints the median frame time of
 * `encode` when only the sun moves, over 120 frames (a different sun direction each frame):
 *
 *   median frame ms: <n>
 *   adapter: <name>
 *
 * A frame is `sky.encode` (one render pass: the sky view) plus nothing else. The time is wall-clock
 * milliseconds from encoding the frame to the GPU finishing it (`gpu.settled()`), so it includes submit
 * latency; it is not a GPU timestamp.
 *
 * `demo/picture.ts` (the sky and its camera, also used by `render-thumbnail.ts`) imports `.wgsl` modules, which
 * Node cannot load, so the demo bundles it with esbuild and the repository's WGSL transform first (the same transform the docs app uses) and imports
 * the result from `node_modules/.cache`.
 */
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
const { CAPTURES, SUN_AZIMUTH, createSkyPicture, direction } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'sky-view-lut-demo',
)) as typeof import('./picture');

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
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba8unorm', label: 'sky-view-lut-demo-output' });
  const { sky, view, set, dispose } = await createSkyPicture(gpu, WIDTH / HEIGHT, CAPTURES[0]!.elevation);

  mkdirSync(outputDir, { recursive: true });
  for (const capture of CAPTURES) {
    set(capture.elevation, capture.exposure);
    frame(gpu, (current) => {
      sky.encode(current);
      current.pass(output, view);
    });
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, capture.name);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  // Only the sun moves: `encode` adds the sky-view pass and nothing else.
  const timings: number[] = [];
  for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
    sky.set({ sunDirection: direction(2 + (index * 58) / (WARMUP_FRAMES + FRAMES), SUN_AZIMUTH) });
    const start = performance.now();
    frame(gpu, (current) => sky.encode(current));
    await gpu.settled();
    if (index >= WARMUP_FRAMES) timings.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(timings).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
  dispose();
} finally {
  gpu.dispose();
}
