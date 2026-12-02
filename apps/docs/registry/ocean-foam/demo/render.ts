/**
 * Headless render of the ocean foam.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/ocean-foam/demo/render.ts <output-dir> [threshold]
 *
 * Runs `fft-ocean` at its defaults (patch 265 m) with `scale [-14, 34, -14]` for 5 simulated seconds
 * (300 frames at 60 per second, `ocean.encode(frame, i / 60)` then `foam.encode(frame, 1 / 60)`), and
 * shows two top-down 768 x 768 greyscale views of one patch (image x = world x, rows = world z, rest
 * positions: foam is stored per rest position), both at the last frame:
 *
 *   ocean-foam-coverage.png      the instant coverage c: a second item, `reset()` then `encode(frame, 0)`
 *   ocean-foam-map-5s.png        the foam map after 5 s: the trail that fades over `lifetime`
 *   ocean-foam-side-by-side.png  both, 1536 x 768, coverage on the left
 *
 * The pixel byte is 255 * foam. `threshold` (optional) replaces the item's default so a candidate default
 * can be looked at; without it the demo uses the item as it ships.
 *
 * It then prints the median wall-clock milliseconds, from encoding a frame to the GPU finishing it
 * (`gpu.settled()`, so it includes submit latency; not a GPU timestamp), over 120 frames after 10 of
 * warm-up, of three frames: one that only calls `foam.encode`, an empty one (the submit latency alone) and
 * `ocean.encode` alone, so the cost of the foam pass is readable as the difference.
 *
 *   median frame ms: foam.encode <a>, empty frame <b>, ocean.encode <c>
 *   adapter: <name>
 *
 * `fft-ocean.ts` and `ocean-foam.ts` import their shaders as `.wgsl` modules, which Node cannot load,
 * so the demo bundles each with esbuild and the repository's WGSL transform first (the transform the docs
 * app uses) and imports the result from `node_modules/.cache`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { effect, frame, init, target } from 'vgpu/node';
import type { Frame, Target } from 'vgpu';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types.
const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const VIEW = 768;
const SIMULATED_SECONDS = 5;
const FPS = 60;
const FRAMES = SIMULATED_SECONDS * FPS;
const TIMED_FRAMES = 120;
const WARMUP_FRAMES = 10;
const SCALE = [-14, 34, -14] as const;

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir> [threshold]');
  process.exit(2);
}
const thresholdArgument = process.argv[3];
const threshold = thresholdArgument === undefined ? undefined : Number(thresholdArgument);
if (threshold !== undefined && !Number.isFinite(threshold)) {
  console.error(`threshold must be a number, got ${thresholdArgument}`);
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

/** Bundles one registry item with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadItem<T>(file: string): Promise<T> {
  const entry = fileURLToPath(new URL(`../../${file}`, import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'ocean-foam-demo');
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    external: ['vgpu', 'vgpu/*'],
    plugins: [docsWgslPlugin()],
    logLevel: 'error',
  });
  mkdirSync(cache, { recursive: true });
  const output = path.join(cache, `${path.basename(file, '.ts')}-${process.pid}.mjs`);
  writeFileSync(output, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${output}`).href)) as T;
  } finally {
    rmSync(output, { force: true });
  }
}

const { createFftOcean } = await loadItem<typeof import('../../fft-ocean/fft-ocean')>('fft-ocean/fft-ocean.ts');
const { createOceanFoam } = await loadItem<typeof import('../ocean-foam')>('ocean-foam/ocean-foam.ts');

const viewEntry = fileURLToPath(new URL('./view.wgsl', import.meta.url));
const viewShader = prepareShader(await resolveShader({ entry: viewEntry }), viewEntry);

/** An RGBA8 read-back as a greyscale PNG (the shader writes v, v, v). */
function greyscale(rgba: Uint8Array, width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  png.data.set(rgba);
  return PNG.sync.write(png, { colorType: 0, inputColorType: 6, inputHasAlpha: true });
}

const gpu = await init();
try {
  mkdirSync(outputDir, { recursive: true });
  const ocean = await createFftOcean(gpu);
  const options = { displacement: ocean.texture, patchSize: ocean.patchSize, scale: SCALE, ...(threshold === undefined ? {} : { threshold }) };
  const foam = await createOceanFoam(gpu, options);
  const instant = await createOceanFoam(gpu, options);
  const output = target(gpu, { size: [VIEW, VIEW], format: 'rgba8unorm', label: 'ocean-foam-demo-view' });
  const view = effect(gpu, viewShader, { label: 'ocean-foam-demo-view' });

  // 5 simulated seconds; the instant coverage is encoded in the last frame, after the displacement.
  for (let index = 0; index < FRAMES; index++) {
    frame(gpu, (current) => {
      ocean.encode(current, index / FPS);
      foam.encode(current, 1 / FPS);
      if (index === FRAMES - 1) {
        instant.reset();
        instant.encode(current, 0);
      }
    });
  }

  const show = async (item: { texture: Target; sampler: GPUSampler }) => {
    view.set({ view: { tiles: 1, gain: 1, _pad: [0, 0] }, map: item.texture, mapSampler: item.sampler });
    frame(gpu, (current) => current.pass(output, view));
    return output.color.read({ mipLevel: 0, region: 'all' });
  };
  const coverage = await show(instant);
  const trail = await show(foam);

  const meanGrey = (pixels: Uint8Array) => {
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += pixels[i]!;
    return sum / (255 * (pixels.length / 4));
  };
  const write = (name: string, bytes: Buffer) => {
    const file = path.join(outputDir, name);
    writeFileSync(file, bytes);
    console.log(`wrote ${file}`);
  };
  write('ocean-foam-coverage.png', greyscale(coverage, VIEW, VIEW));
  write('ocean-foam-map-5s.png', greyscale(trail, VIEW, VIEW));

  const both = new Uint8Array(2 * VIEW * VIEW * 4);
  for (let row = 0; row < VIEW; row++) {
    both.set(coverage.subarray(row * VIEW * 4, (row + 1) * VIEW * 4), row * 2 * VIEW * 4);
    both.set(trail.subarray(row * VIEW * 4, (row + 1) * VIEW * 4), (row * 2 + 1) * VIEW * 4);
  }
  write('ocean-foam-side-by-side.png', greyscale(both, 2 * VIEW, VIEW));
  console.log(
    `threshold ${threshold ?? 'default'}: mean of the image, instant coverage ${meanGrey(coverage).toFixed(5)}, foam map after ${SIMULATED_SECONDS} s ${meanGrey(trail).toFixed(5)}`,
  );

  const time = async (encode: (current: Frame) => void) => {
    const timings: number[] = [];
    for (let index = 0; index < WARMUP_FRAMES + TIMED_FRAMES; index++) {
      const start = performance.now();
      frame(gpu, encode);
      await gpu.settled();
      if (index >= WARMUP_FRAMES) timings.push(performance.now() - start);
    }
    return median(timings);
  };
  const foamMs = await time((current) => foam.encode(current, 1 / FPS));
  const emptyMs = await time(() => {});
  const oceanMs = await time((current) => ocean.encode(current, 0));
  console.log(`median frame ms: foam.encode ${foamMs.toFixed(3)}, empty frame ${emptyMs.toFixed(3)}, ocean.encode ${oceanMs.toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);

  view.dispose();
  instant.dispose();
  foam.dispose();
  ocean.dispose();
} finally {
  gpu.dispose();
}
