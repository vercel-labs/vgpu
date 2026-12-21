/**
 * Headless render of the realistic ocean.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/examples/realistic-ocean/demo/render.ts <output-dir>
 *
 * Writes four 1600 x 900 PNGs to <output-dir>, each after 6 simulated seconds at 60 frames per
 * second from a fresh foam map (the foam needs history). The first three: camera 4 m above the
 * water looking 20 degrees to the side of the sun, 4 degrees down:
 *
 *   ocean-golden-hour.png   sun 8 degrees above the horizon
 *   ocean-midday.png        sun 55 degrees
 *   ocean-dusk.png          sun 1 degree
 *   ocean-hero.png          sun 5 degrees, camera 3 m up looking 9 degrees to its side, 3 degrees down
 *
 * then prints the median frame time of `encode` at 1600 x 900 over 120 frames (wall-clock from
 * encoding the frame to the GPU finishing it, `gpu.settled()`; includes submit latency):
 *
 *   median frame ms: <n>
 *   adapter: <name>
 *
 * `realistic-ocean.ts` and the items it uses import their shaders as `.wgsl` modules, which Node
 * cannot load, so the demo bundles it with esbuild and the repository's WGSL transform first.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { frame, init, target } from 'vgpu/node';

const { docsWgslPlugin } = (await import(
  new URL('../../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const WIDTH = 1600;
const HEIGHT = 900;
const FPS = 60;
const SECONDS = 6;
const TIMED_FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAMERA_HEIGHT = 4;
const SIDE_DEGREES = 20;
const PITCH_DEGREES = -4;
/** Azimuth of the sun, degrees from -z towards +x. */
const SUN_AZIMUTH = 0;
const SCENES = [
  { name: 'golden-hour', elevation: 8, height: CAMERA_HEIGHT, side: SIDE_DEGREES, pitch: PITCH_DEGREES },
  { name: 'midday', elevation: 55, height: CAMERA_HEIGHT, side: SIDE_DEGREES, pitch: PITCH_DEGREES },
  { name: 'dusk', elevation: 1, height: CAMERA_HEIGHT, side: SIDE_DEGREES, pitch: PITCH_DEGREES },
  { name: 'hero', elevation: 5, height: 3, side: 9, pitch: -3 },
] as const;

type Vec3 = [number, number, number];

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Unit vector at `elevation` above the horizon and `azimuth` from -z towards +x. */
function direction(elevation: number, azimuth: number): Vec3 {
  const e = radians(elevation);
  const a = radians(azimuth);
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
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

/** Bundles `realistic-ocean.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadRealisticOcean(): Promise<typeof import('../realistic-ocean')> {
  const entry = fileURLToPath(new URL('../realistic-ocean.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../..', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'realistic-ocean-demo');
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
  const file = path.join(cache, `realistic-ocean-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${file}`).href)) as typeof import('../realistic-ocean');
  } finally {
    rmSync(file, { force: true });
  }
}

const { createRealisticOcean } = await loadRealisticOcean();

const gpu = await init();
try {
  const size: [number, number] = [WIDTH, HEIGHT];
  const output = target(gpu, { size, format: 'rgba8unorm-srgb', label: 'realistic-ocean-demo-output' });
  const cameraFor = (scene: (typeof SCENES)[number]) => {
    const look = direction(scene.pitch, SUN_AZIMUTH + scene.side);
    return {
      position: [0, scene.height, 0] as Vec3,
      target: [look[0] * 100, scene.height + look[1] * 100, look[2] * 100] as Vec3,
    };
  };
  let camera = cameraFor(SCENES[0]);
  const ocean = await createRealisticOcean(gpu, { size, sunDirection: direction(SCENES[0].elevation, SUN_AZIMUTH) });
  const render = (time: number, deltaSeconds: number) =>
    frame(gpu, (current) => ocean.encode(current, { time, deltaSeconds, camera }, output));

  mkdirSync(outputDir, { recursive: true });
  for (const scene of SCENES) {
    ocean.set({ sunDirection: direction(scene.elevation, SUN_AZIMUTH) });
    camera = cameraFor(scene);
    ocean.reset();
    const frames = SECONDS * FPS;
    for (let index = 0; index <= frames; index++) render(index / FPS, index === 0 ? 0 : 1 / FPS);
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, `ocean-${scene.name}.png`);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  ocean.set({ sunDirection: direction(SCENES[0].elevation, SUN_AZIMUTH) });
  camera = cameraFor(SCENES[0]);
  const timings: number[] = [];
  for (let index = 0; index < WARMUP_FRAMES + TIMED_FRAMES; index++) {
    const start = performance.now();
    render(SECONDS + index / FPS, 1 / FPS);
    await gpu.settled();
    if (index >= WARMUP_FRAMES) timings.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(timings).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
  ocean.dispose();
} finally {
  gpu.dispose();
}
