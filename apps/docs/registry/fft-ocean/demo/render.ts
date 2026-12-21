/**
 * Headless render of the FFT ocean.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/fft-ocean/demo/render.ts <output-dir>
 *
 * Renders a 256 x 256 cell grid of 400 m x 400 m, displaced and lit by `surface.wgsl`, with the
 * camera of the contract (eye (0, 22, 120), target (0, 0, 0), vertical field of view 45 degrees), into
 * an `rgba8unorm-srgb` target, which encodes the shader's linear output as sRGB on write. Writes
 * `ocean-t0.0s.png` and `ocean-t1.5s.png` (1280 x 720) to <output-dir>, then prints the median frame
 * time over 120 frames, with `encode` called every frame (a different time each frame):
 *
 *   median frame ms: <n>
 *   adapter: <name>
 *
 * It then runs frames 0 to 95 at 60 per second with a CPU reader (`createFftOceanReader`) capturing
 * after each `encode`, and writes `ocean-buoys.png`: the sea at t = 95 / 60 s with 26 markers
 * (`buoys.wgsl`, cubes of 0.4 m) at `(x, heightAt(x, z, t), z)`: a 5 x 5 grid 20 m apart and one at the
 * steepest point of the patch in view. It queries at that time without waiting for the last read, so
 * the answers are the reader's usual ones, a little behind the field, and the markers sit on the
 * surface the shader draws.
 *
 * A frame is `ocean.encode` (one compute pass of 3 kernels, one bake pass) plus the draw of the grid.
 * The time is wall-clock milliseconds from encoding the frame to the GPU finishing it
 * (`gpu.settled()`), so it includes submit latency; it is not a GPU timestamp.
 *
 * Then the cascades (`createFftOceanCascades`, drawn by `cascades-surface.wgsl`), 640 x 720 each, the single
 * field on the left and the three cascades on the right, with the same camera, mesh, light and foam
 * threshold, joined in one 1280 x 720 PNG with a 2 pixel dark line between them:
 *
 *   ocean-cascades-3m.png    the camera 3 m above the mean water level, looking at the horizon
 *   ocean-cascades-60m.png   the camera 60 m above it, looking at the horizon
 *
 * and prints the median time of one `encode` (a frame that only encodes, then `gpu.settled()`, 120 frames
 * after 10 warm-up frames), for the single field and for the cascades, measured the same way:
 *
 *   median encode ms, single field: <n>
 *   median encode ms, cascades: <n>
 *
 * `demo/picture.ts` (the cascades view, also used by `render-thumbnail.ts`) and `fft-ocean.ts` import `.wgsl`
 * modules, which Node cannot load, so the demo bundles them with esbuild and the repository's WGSL transform first (the same transform the docs app uses)
 * and imports the result from `node_modules/.cache`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, frame, init, target } from 'vgpu/node';
import type { Frame } from 'vgpu';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types. `picture.ts` re-exports
// the item and imports a `.wgsl` file, which Node cannot load, so it is bundled first.
const { importBundled } = (await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const {
  CASCADES_TIME, CASCADES_VIEWS, EYE, FOAM_THRESHOLD, HEIGHT_SCALE,
  createCascadesDraw, createFftOcean, createFftOceanCascades, createFftOceanReader, createSeaTarget,
  fftOceanCascadesUniform, fftOceanSurfaceUniform, viewProjection,
} = (await importBundled(new URL('./picture.ts', import.meta.url), 'fft-ocean-demo')) as typeof import('./picture');

const WIDTH = 1280;
const HEIGHT = 720;
const GRID = 256;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAPTURE_TIMES = [0, 1.5];
const BUOY_FRAME = 95;
const BUOY_TIME = BUOY_FRAME / 60;
const BUOY_SPACING = 20;
const BUOY_HALF_SIZE = 0.2;
const HALF_WIDTH = WIDTH / 2;
const DIVIDER = 2;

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

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const surfaceEntry = fileURLToPath(new URL('./surface.wgsl', import.meta.url));
const surfaceShader = prepareShader(await resolveShader({ entry: surfaceEntry }), surfaceEntry);
const buoysEntry = fileURLToPath(new URL('./buoys.wgsl', import.meta.url));
const buoysShader = prepareShader(await resolveShader({ entry: buoysEntry }), buoysEntry);
const gpu = await init();
try {
  const size: [number, number] = [WIDTH, HEIGHT];
  const output = createSeaTarget(gpu, size, 'fft-ocean-demo-output');
  const ocean = await createFftOcean(gpu);
  const surface = draw(gpu, {
    shader: surfaceShader,
    vertices: 6 * GRID * GRID,
    cull: 'none',
    label: 'fft-ocean-demo-surface',
    set: {
      ocean: fftOceanSurfaceUniform(ocean),
      field: ocean.texture,
      fieldSampler: ocean.sampler,
      scene: { viewProjection: viewProjection(WIDTH / HEIGHT), cameraPosition: EYE, foamThreshold: FOAM_THRESHOLD },
    },
  });

  const render = (time: number) =>
    frame(gpu, (current) => {
      ocean.encode(current, time);
      current.pass(output, surface);
    });

  mkdirSync(outputDir, { recursive: true });
  for (const time of CAPTURE_TIMES) {
    render(time);
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, `ocean-t${time.toFixed(1)}s.png`);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  const timings: number[] = [];
  for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
    const start = performance.now();
    render(index / 60);
    await gpu.settled();
    if (index >= WARMUP_FRAMES) timings.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(timings).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);

  // The reader: run the loop, paced like a 60 Hz display, to frame BUOY_FRAME, with a capture after each
  // encode. The reads are counted through the texture only to report how many there were.
  const color = ocean.texture.color;
  const readBytes = color.read.bind(color);
  let readsStarted = 0;
  let readsDone = 0;
  color.read = (...args) => {
    readsStarted++;
    return readBytes(...args).finally(() => void readsDone++);
  };
  const reader = createFftOceanReader(ocean);
  const loopStart = performance.now();
  for (let index = 0; index <= BUOY_FRAME; index++) {
    const time = index / 60;
    frame(gpu, (current) => {
      ocean.encode(current, time);
      reader.capture(current, time);
      current.pass(output, surface);
    });
    const wait = loopStart + ((index + 1) * 1000) / 60 - performance.now();
    if (wait > 0) await sleep(wait);
  }
  // No wait for the last read: it may still be running, and the reader answers from the copies it has.
  if (!reader.ready) throw new Error('the reader has no copy of the field after the loop');
  console.log(`reader: ${readsStarted} reads started, ${readsDone} arrived, in ${BUOY_FRAME + 1} frames, ready ${reader.ready}`);

  // The steepest point in view: the texel with the largest slope of the scaled height (central differences
  // one texel apart), among those whose rest position, moved by whole patches to lie nearest the origin,
  // is inside x in [-60, 60], z in [-80, 40] m (the patch is wider than the view).
  const field = await ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
  const cells = 256;
  const spacing = ocean.patchSize / cells;
  const heightOf = (i: number, j: number) => field[(((j + cells) % cells) * cells + ((i + cells) % cells)) * 4 + 1]! * HEIGHT_SCALE;
  const nearest = (value: number) => value - ocean.patchSize * Math.round(value / ocean.patchSize);
  let steepest = { slope: -1, x: 0, z: 0 };
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x = nearest((i + 0.5) * spacing);
      const z = nearest((j + 0.5) * spacing);
      if (x < -60 || x > 60 || z < -80 || z > 40) continue;
      const slope = Math.hypot(heightOf(i + 1, j) - heightOf(i - 1, j), heightOf(i, j + 1) - heightOf(i, j - 1)) / (2 * spacing);
      if (slope > steepest.slope) steepest = { slope, x, z };
    }
  }
  console.log(`steepest point in view: rest (${steepest.x.toFixed(1)}, ${steepest.z.toFixed(1)}) m, slope ${steepest.slope.toFixed(3)}`);

  const markers: number[][] = [];
  for (let row = -2; row <= 2; row++) {
    for (let column = -2; column <= 2; column++) {
      const x = column * BUOY_SPACING;
      const z = row * BUOY_SPACING;
      markers.push([x, reader.heightAt(x, z, BUOY_TIME), z, BUOY_HALF_SIZE]);
    }
  }
  markers.push([steepest.x, reader.heightAt(steepest.x, steepest.z, BUOY_TIME), steepest.z, BUOY_HALF_SIZE]);
  const buoys = draw(gpu, {
    shader: buoysShader,
    vertices: 36,
    instances: markers.length,
    cull: 'none',
    label: 'fft-ocean-demo-buoys',
    set: { buoys: { viewProjection: viewProjection(WIDTH / HEIGHT), markers } },
  });
  frame(gpu, (current) => {
    ocean.encode(current, BUOY_TIME);
    current.pass(output, surface);
    current.pass({ target: output, clear: false }, buoys);
  });
  const buoyPixels = await output.color.read({ mipLevel: 0, region: 'all' });
  const buoyPng = new PNG({ width: WIDTH, height: HEIGHT });
  buoyPng.data.set(buoyPixels);
  const buoyFile = path.join(outputDir, 'ocean-buoys.png');
  writeFileSync(buoyFile, PNG.sync.write(buoyPng));
  console.log(`wrote ${buoyFile}`);
  reader.dispose();

  // The cascades next to the single field. The single field goes through the same shader, bound to all
  // three inputs with weights (1, 0, 0) and no fade: its result is `fftOceanSample` of that field.
  const sea = await createFftOceanCascades(gpu);
  const halfSize: [number, number] = [HALF_WIDTH, HEIGHT];
  const left = createSeaTarget(gpu, halfSize, 'fft-ocean-demo-single');
  const right = createSeaTarget(gpu, halfSize, 'fft-ocean-demo-cascades');
  for (const view of CASCADES_VIEWS) {
    const single = createCascadesDraw(gpu, view, HALF_WIDTH / HEIGHT, 'fft-ocean-demo-cascades-single', {
      sea: { patchSizes: [ocean.patchSize, ocean.patchSize, ocean.patchSize], heightScale: HEIGHT_SCALE, weights: [1, 0, 0], choppyScale: 14 },
      fields: [ocean.texture, ocean.texture, ocean.texture],
      sampler: ocean.sampler,
      shadeWeights: [1, 0, 0],
      fade: 0,
    });
    const cascades = createCascadesDraw(gpu, view, HALF_WIDTH / HEIGHT, 'fft-ocean-demo-cascades-three', {
      sea: fftOceanCascadesUniform(sea, { height: HEIGHT_SCALE }),
      fields: [sea.cascades[0].texture, sea.cascades[1].texture, sea.cascades[2].texture],
      sampler: sea.sampler,
      shadeWeights: [1, 1, 1],
      fade: 1,
    });
    // One frame: both seas at the same time, each drawn into its own half.
    frame(gpu, (current) => {
      ocean.encode(current, CASCADES_TIME);
      sea.encode(current, CASCADES_TIME);
      current.pass(left, single);
      current.pass(right, cascades);
    });
    const pixels = [await left.color.read({ mipLevel: 0, region: 'all' }), await right.color.read({ mipLevel: 0, region: 'all' })];
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    for (let row = 0; row < HEIGHT; row++) {
      for (const [side, half] of pixels.entries()) {
        png.data.set(half.subarray(row * HALF_WIDTH * 4, (row + 1) * HALF_WIDTH * 4), (row * WIDTH + side * HALF_WIDTH) * 4);
      }
      for (let column = HALF_WIDTH - DIVIDER / 2; column < HALF_WIDTH + DIVIDER / 2; column++) png.data.set([8, 8, 8, 255], (row * WIDTH + column) * 4);
    }
    const file = path.join(outputDir, view.file);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  // The cost of one `encode`: a frame that does nothing else, then wait for the GPU. Same method for both.
  const encodeTimes = async (encode: (current: Frame, time: number) => void): Promise<number> => {
    const samples: number[] = [];
    for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
      const start = performance.now();
      frame(gpu, (current) => encode(current, index / 60));
      await gpu.settled();
      if (index >= WARMUP_FRAMES) samples.push(performance.now() - start);
    }
    return median(samples);
  };
  console.log(`median encode ms, single field: ${(await encodeTimes((current, time) => ocean.encode(current, time))).toFixed(3)}`);
  console.log(`median encode ms, cascades: ${(await encodeTimes((current, time) => sea.encode(current, time))).toFixed(3)}`);
  sea.dispose();
  ocean.dispose();
} finally {
  gpu.dispose();
}
