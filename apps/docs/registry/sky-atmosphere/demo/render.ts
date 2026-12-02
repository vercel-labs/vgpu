/**
 * Headless render of the sky atmosphere.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/sky-atmosphere/demo/render.ts <output-dir>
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
 * `sky-atmosphere.ts` imports its shaders as `.wgsl` modules, which Node cannot load, so the demo bundles it
 * with esbuild and the repository's WGSL transform first (the same transform the docs app uses) and imports
 * the result from `node_modules/.cache`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { effect, frame, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types.
const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const WIDTH = 960;
const HEIGHT = 540;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const FIELD_OF_VIEW = 70;
const PITCH = 10;
const SUN_AZIMUTH = 0;
const CAPTURES = [
  { name: 'sky-sun-60deg.png', elevation: 60, exposure: 8 },
  { name: 'sky-sun-10deg.png', elevation: 10, exposure: 10 },
  { name: 'sky-sun-2deg.png', elevation: 2, exposure: 14 },
];

type Vec3 = [number, number, number];

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Unit vector at `elevation` degrees above the horizon and `azimuth` degrees from +x towards +z. */
function direction(elevation: number, azimuth: number): Vec3 {
  return [Math.cos(rad(elevation)) * Math.cos(rad(azimuth)), Math.sin(rad(elevation)), Math.cos(rad(elevation)) * Math.sin(rad(azimuth))];
}

/** The `SkyDemoCamera` uniform: a camera at the observer that looks towards the sun's azimuth. */
function camera(exposure: number) {
  const forward = direction(PITCH, SUN_AZIMUTH);
  const world: Vec3 = [0, 1, 0];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const right = cross(forward, world);
  const rightLength = Math.hypot(...right);
  const unitRight: Vec3 = [right[0] / rightLength, right[1] / rightLength, right[2] / rightLength];
  const up = cross(unitRight, forward);
  return {
    forward,
    tanHalfFov: Math.tan(rad(FIELD_OF_VIEW) / 2),
    right: unitRight,
    aspect: WIDTH / HEIGHT,
    up,
    exposure,
  };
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

/** Bundles `sky-atmosphere.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadSkyAtmosphere(): Promise<typeof import('../sky-atmosphere')> {
  const entry = fileURLToPath(new URL('../sky-atmosphere.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'sky-atmosphere-demo');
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
  const file = path.join(cache, `sky-atmosphere-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${file}`).href)) as typeof import('../sky-atmosphere');
  } finally {
    rmSync(file, { force: true });
  }
}

const { createSkyAtmosphere, skyAtmosphereUniform } = await loadSkyAtmosphere();

const skyEntry = fileURLToPath(new URL('./sky.wgsl', import.meta.url));
const skyShader = prepareShader(await resolveShader({ entry: skyEntry }), skyEntry);

const gpu = await init();
try {
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba8unorm', label: 'sky-atmosphere-demo-output' });
  const sky = await createSkyAtmosphere(gpu, { sunDirection: direction(CAPTURES[0]!.elevation, SUN_AZIMUTH) });
  const view = effect(gpu, skyShader, {
    label: 'sky-atmosphere-demo-sky',
    set: {
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      samp: sky.sampler,
    },
  });

  mkdirSync(outputDir, { recursive: true });
  for (const capture of CAPTURES) {
    sky.set({ sunDirection: direction(capture.elevation, SUN_AZIMUTH) });
    view.set({ sky: skyAtmosphereUniform(sky), camera: camera(capture.exposure) });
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
  sky.dispose();
} finally {
  gpu.dispose();
}
