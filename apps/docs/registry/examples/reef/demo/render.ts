/**
 * Headless render of the reef from a few camera angles, plus a frame-time measurement.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/examples/reef/demo/render.ts <output-dir> [width] [height]
 *
 * Simulates 6 s at 30 steps per second so the school, the sand plume and any temporal
 * passes settle, then writes `reef-<view>.png` for each camera below. Prints the median
 * wall-clock milliseconds per frame over 120 frames (encode to `gpu.settled()`), and the adapter.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { importBundled } = (await import(
  new URL('../../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const { createReefPicture } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'reef-demo',
)) as typeof import('./picture');
const { reefCamera } = (await importBundled(new URL('../reef.ts', import.meta.url), 'reef-camera')) as typeof import('../reef');

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir> [width] [height]');
  process.exit(2);
}
const WIDTH = Number(process.argv[3] ?? 1280);
const HEIGHT = Number(process.argv[4] ?? 720);

const views = {
  default: { ...reefCamera },
  close: { ...reefCamera, distance: 7, yaw: 0.6, pitch: -0.05 },
  side: { ...reefCamera, yaw: 1.7, distance: 16, pitch: 0.2 },
  low: { ...reefCamera, yaw: -0.9, distance: 11, pitch: -0.3 },
  top: { ...reefCamera, yaw: 0.3, distance: 9, pitch: 0.55 },
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const gpu = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 4 } });
try {
  mkdirSync(outputDir, { recursive: true });
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba8unorm-srgb', label: 'reef-demo-output' });
  const camera = { ...reefCamera };
  const picture = await createReefPicture(gpu, output, camera);
  let time = 0;
  const step = 1 / 30;
  for (let i = 0; i < 180; i++) {
    time += step;
    frame(gpu, (f) => picture.encode(f, output, time, step));
    if (i % 30 === 0) await gpu.settled();
  }
  for (const [name, view] of Object.entries(views)) {
    Object.assign(camera, view);
    // A few frames per view so temporal passes converge on the new camera.
    for (let i = 0; i < 12; i++) {
      time += step;
      frame(gpu, (f) => picture.encode(f, output, time, step));
    }
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, `reef-${name}.png`);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }
  Object.assign(camera, views.default);
  const timings: number[] = [];
  for (let i = 0; i < 130; i++) {
    const start = performance.now();
    time += step;
    frame(gpu, (f) => picture.encode(f, output, time, step));
    await gpu.settled();
    if (i >= 10) timings.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(timings).toFixed(3)} at ${WIDTH}x${HEIGHT}`);
  const info = (gpu.gpu as GPUDevice & { adapterInfo?: Record<string, string> }).adapterInfo;
  console.log(`adapter: ${info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown'}`);
  picture.dispose();
} finally {
  gpu.dispose();
}
