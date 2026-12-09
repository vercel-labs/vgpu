/**
 * Headless render of the raymarched cloud layer.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/raymarched-cloud-layer/demo/render.ts <output-dir>
 *
 * Draws `sky-view-lut` and this item's clouds with `sky.wgsl` (the clouds composed over the sky and the
 * sun disc, a flat dark sea below the horizon, tone mapped as `1 - exp(-exposure * L)` and gamma 2.2) for a
 * camera 4 m above the sea, vertical field of view 60 degrees, into 1280 x 720 `rgba8unorm` targets, and
 * writes to <output-dir>:
 *
 *   clouds-noon.png, clouds-golden-hour.png, clouds-twilight.png        sun 60, 6 and -4 degrees
 *   clouds-coverage-0.00.png, -0.45.png, -0.85.png                      the same sky at three coverages
 *   clouds-noon-yaw1.png                                                the noon view turned by 1 degree
 *
 * Then it prints (contract 7.6):
 *
 *   grain: the mean absolute alpha difference between horizontally adjacent view texels over the cloudy
 *     texels between 5 and 30 degrees of elevation, in the noon view and in the one turned by 1 degree,
 *     and the correlation of the two views' high-pass alpha at the same texels (the clouds move with the yaw
 *     and stay partly correlated, so this is for comparison, not a threshold);
 *   budget: for coverage 0.45 and 0.85 and for the preview's view (pitched 8 degrees) and a view pitched 0
 *     degrees, sun 20 degrees, the median over 120 frames of the GPU time of the item's march pass
 *     (`timer(gpu)` span), after warm-up frames, plus the wall-clock median around `encode` and
 *     `gpu.settled()` (not a GPU timestamp: it includes submit latency), and the wall-clock time of the first
 *     `encode` of a new item (the four noise passes and the first march);
 *   adapter: <name>.
 *
 * `demo/picture.ts` imports `.wgsl` modules, which Node cannot load, so the demo bundles it with esbuild and
 * the repository's WGSL transform first (the same transform the docs app uses) and imports the result from
 * `node_modules/.cache`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target, timer } from 'vgpu/node';
import type { Frame, TimerSpan } from 'vgpu';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types. `picture.ts` imports `.wgsl`
// files, which Node cannot load, so it is bundled first.
const { importBundled } = (await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const { CAPTURES, PREVIEW, createCloudsPicture } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'raymarched-cloud-layer-demo',
)) as typeof import('./picture');

type Capture = import('./picture').Capture;

const WIDTH = 1280;
const HEIGHT = 720;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const SPAN = 'clouds-march';

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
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

/**
 * A view of `current` whose `pass` also carries the timer span, so the item's one render pass is timed
 * without the item knowing about timers. Everything else goes straight to the frame.
 */
function timed(current: Frame, span: TimerSpan): Frame {
  return new Proxy(current, {
    get(frameTarget, property) {
      if (property === 'pass') {
        return (first: unknown, ...rest: unknown[]) =>
          (current.pass as (...args: unknown[]) => unknown)(
            first && typeof first === 'object' && 'target' in first ? { ...first, timer: span } : first,
            ...rest,
          );
      }
      const value = Reflect.get(frameTarget, property, frameTarget);
      return typeof value === 'function' ? value.bind(frameTarget) : value;
    },
  });
}

/** The alpha image of a view target (read back as floats) and the ray elevation of each texel. */
interface ViewImage {
  size: [number, number];
  alpha: Float32Array;
  elevation: Float32Array;
}

function elevationAt(camera: { rayForward: number[]; rayRight: number[]; rayUp: number[] }, size: readonly [number, number], i: number, j: number): number {
  const ndcX = (2 * (i + 0.5)) / size[0] - 1;
  const ndcY = 1 - (2 * (j + 0.5)) / size[1];
  const y = camera.rayForward[1]! + ndcX * camera.rayRight[1]! + ndcY * camera.rayUp[1]!;
  const x = camera.rayForward[0]! + ndcX * camera.rayRight[0]! + ndcY * camera.rayUp[0]!;
  const z = camera.rayForward[2]! + ndcX * camera.rayRight[2]! + ndcY * camera.rayUp[2]!;
  return (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
}

/** Mean absolute alpha difference between horizontally adjacent texels, over cloudy texels at 5 to 30 degrees of elevation. */
function grain(image: ViewImage): { value: number; texels: number } {
  const [w, h] = image.size;
  let sum = 0;
  let count = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i + 1 < w; i++) {
      const k = j * w + i;
      const elevation = image.elevation[k]!;
      if (elevation < 5 || elevation > 30 || image.alpha[k]! >= 0.99) continue;
      sum += Math.abs(image.alpha[k]! - image.alpha[k + 1]!);
      count++;
    }
  }
  return { value: count ? sum / count : NaN, texels: count };
}

/** Pearson correlation of the high-pass (value minus the 3 x 3 mean) alpha of two views at the same texels, over texels cloudy in both. */
function fixedPatternCorrelation(a: ViewImage, b: ViewImage): number {
  const [w, h] = a.size;
  const highPass = (image: ViewImage, i: number, j: number): number => {
    let sum = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) sum += image.alpha[(j + dj) * w + i + di]!;
    return image.alpha[j * w + i]! - sum / 9;
  };
  const xs: number[] = [];
  const ys: number[] = [];
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      const elevation = a.elevation[k]!;
      if (elevation < 5 || elevation > 30 || a.alpha[k]! >= 0.99 || b.alpha[k]! >= 0.99) continue;
      xs.push(highPass(a, i, j));
      ys.push(highPass(b, i, j));
    }
  }
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
  const mx = mean(xs);
  const my = mean(ys);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let k = 0; k < xs.length; k++) {
    cov += (xs[k]! - mx) * (ys[k]! - my);
    vx += (xs[k]! - mx) ** 2;
    vy += (ys[k]! - my) ** 2;
  }
  return cov / Math.sqrt(vx * vy + 1e-30);
}

// The timer needs the "timestamp-query" feature; without it the GPU spans are unknown and only the
// wall-clock numbers are printed.
let gpu: Awaited<ReturnType<typeof init>>;
let hasTimestamps = true;
try {
  gpu = await init({ requiredFeatures: ['timestamp-query'] });
} catch {
  hasTimestamps = false;
  gpu = await init();
}
try {
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba8unorm', label: 'raymarched-cloud-layer-demo-output' });
  const picture = await createCloudsPicture(gpu, [WIDTH, HEIGHT], CAPTURES[0]!);
  mkdirSync(outputDir, { recursive: true });

  const writePng = async (name: string) => {
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, name);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  };
  const readImage = async (): Promise<ViewImage> => {
    const size = picture.clouds.view.size as [number, number];
    const floats = await picture.clouds.view.color.readFloats({ mipLevel: 0, region: 'all' });
    const alpha = new Float32Array(size[0] * size[1]);
    const elevation = new Float32Array(size[0] * size[1]);
    const camera = picture.camera();
    for (let j = 0; j < size[1]; j++) {
      for (let i = 0; i < size[0]; i++) {
        alpha[j * size[0] + i] = floats[(j * size[0] + i) * 4 + 3]!;
        elevation[j * size[0] + i] = elevationAt(camera as never, size, i, j);
      }
    }
    return { size, alpha, elevation };
  };

  // The pictures, all at time 0 (the result does not depend on earlier frames).
  let noon: ViewImage | undefined;
  for (const capture of CAPTURES) {
    picture.set(capture);
    frame(gpu, (current) => picture.encode(current, output, 0));
    await writePng(capture.name);
    if (capture === CAPTURES[0]) noon = await readImage();
  }
  const yawed: Capture = { ...CAPTURES[0]!, name: 'clouds-noon-yaw1.png', yaw: 1 };
  picture.set(yawed);
  frame(gpu, (current) => picture.encode(current, output, 0));
  await writePng(yawed.name);
  const turned = await readImage();
  const grainNoon = grain(noon!);
  const grainTurned = grain(turned);
  console.log(
    `grain (mean |alpha difference| of horizontally adjacent view texels, cloudy, 5 to 30 degrees): noon ${grainNoon.value.toFixed(5)} over ${grainNoon.texels} texels, turned by 1 degree ${grainTurned.value.toFixed(5)} over ${grainTurned.texels} texels`,
  );
  console.log(`grain: correlation of the high-pass alpha of the two views at the same texels: ${fixedPatternCorrelation(noon!, turned).toFixed(4)}`);
  console.log('grain: the example\'s converged still was not measured by this demo (it does not import the example)');

  // The first `encode` of a new item: the noise passes and the first march. Wall clock, `settled` included.
  picture.dispose();
  const firstPicture = await createCloudsPicture(gpu, [WIDTH, HEIGHT], PREVIEW);
  const firstStart = performance.now();
  frame(gpu, (current) => {
    firstPicture.sky.encode(current);
    firstPicture.clouds.encode(current, { time: 0, camera: firstPicture.camera() });
  });
  await gpu.settled();
  const firstEncodeMs = performance.now() - firstStart;
  console.log(`first encode ms (wall clock, sky tables and four noise passes and first march, 1280 x 720): ${firstEncodeMs.toFixed(3)}`);

  // The budget: the item's march pass, GPU time from the timer span and wall clock around encode + settled.
  const passTimer = hasTimestamps ? timer(gpu) : undefined;
  const span = passTimer?.span(SPAN);
  let lastSpan: number | undefined;
  passTimer?.onResults((spans) => {
    lastSpan = spans[SPAN];
  });
  const measure = async (label: string, capture: Capture): Promise<void> => {
    firstPicture.set(capture);
    const wall: number[] = [];
    const spans: number[] = [];
    for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
      lastSpan = undefined;
      const start = performance.now();
      frame(gpu, (current) => {
        firstPicture.sky.encode(current);
        firstPicture.clouds.encode(span ? timed(current, span) : current, { time: index / 60, camera: firstPicture.camera() });
      });
      await gpu.settled();
      if (index >= WARMUP_FRAMES) {
        wall.push(performance.now() - start);
        if (lastSpan !== undefined) spans.push(lastSpan);
      }
    }
    const gpuText = spans.length ? `${median(spans).toFixed(3)} (${spans.length} spans)` : 'unknown';
    console.log(`budget ${label}: march pass GPU ms median ${gpuText}; wall-clock encode + settled ms median ${median(wall).toFixed(3)}`);
  };
  for (const coverage of [0.45, 0.85]) {
    await measure(`coverage ${coverage}, preview view (pitch 8)`, { ...PREVIEW, coverage });
    await measure(`coverage ${coverage}, horizon view (pitch 0)`, { ...PREVIEW, coverage, pitch: 0 });
  }
  console.log(`timer(gpu) available: ${hasTimestamps}`);
  console.log(`adapter: ${adapterName(gpu.device as unknown as GPUDevice)}`);
  passTimer?.dispose();
  firstPicture.dispose();
} finally {
  gpu.dispose();
}
