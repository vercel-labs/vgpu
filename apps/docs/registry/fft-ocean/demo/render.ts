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
 * A frame is `ocean.encode` (one compute pass of 3 kernels, one bake pass) plus the draw of the grid.
 * The time is wall-clock milliseconds from encoding the frame to the GPU finishing it
 * (`gpu.settled()`), so it includes submit latency; it is not a GPU timestamp.
 *
 * `fft-ocean.ts` imports its shaders as `.wgsl` modules, which Node cannot load, so the demo bundles
 * it with esbuild and the repository's WGSL transform first (the same transform the docs app uses)
 * and imports the result from `node_modules/.cache`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, frame, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types.
const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const WIDTH = 1280;
const HEIGHT = 720;
const GRID = 256;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAPTURE_TIMES = [0, 1.5];
const FOAM_THRESHOLD = 1.05;
const EYE: Vec3 = [0, 22, 120];
// Linear colour of the empty background (the demo has no sky); the sRGB target encodes it on write.
const BACKGROUND: [number, number, number, number] = [0.02, 0.03, 0.05, 1];

type Vec3 = [number, number, number];

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

/** Column-major view-projection for eye (0, 22, 120) looking at the origin, 45 degree vertical fov. */
function viewProjection(aspect: number): Float32Array {
  const eye: Vec3 = EYE;
  const centre: Vec3 = [0, 0, 0];
  const up: Vec3 = [0, 1, 0];
  const near = 0.5;
  const far = 1000;

  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = (a: Vec3): Vec3 => {
    const length = Math.hypot(...a);
    return [a[0] / length, a[1] / length, a[2] / length];
  };

  const zAxis = normalize(sub(eye, centre));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1,
  ];

  const f = 1 / Math.tan((45 * Math.PI) / 180 / 2);
  // WebGPU clip space: z in [0, 1], right-handed view space looking down -z.
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ];

  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + row]! * view[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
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

/** Bundles `fft-ocean.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadFftOcean(): Promise<typeof import('../fft-ocean')> {
  const entry = fileURLToPath(new URL('../fft-ocean.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'fft-ocean-demo');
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
  const file = path.join(cache, `fft-ocean-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${file}`).href)) as typeof import('../fft-ocean');
  } finally {
    rmSync(file, { force: true });
  }
}

const { createFftOcean, fftOceanSurfaceUniform } = await loadFftOcean();

const surfaceEntry = fileURLToPath(new URL('./surface.wgsl', import.meta.url));
const surfaceShader = prepareShader(await resolveShader({ entry: surfaceEntry }), surfaceEntry);

const gpu = await init();
try {
  const size: [number, number] = [WIDTH, HEIGHT];
  const output = target(gpu, { size, format: 'rgba8unorm-srgb', depth: true, clearColor: BACKGROUND, label: 'fft-ocean-demo-output' });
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
  ocean.dispose();
} finally {
  gpu.dispose();
}
