/**
 * Headless render of the particle ocean with and without pyramid bloom.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/pyramid-bloom/demo/render.ts <output-dir>
 *
 * Renders one frame at t = 1.5 s (the camera of the gerstner-waves demo) into an rgba16float target,
 * then writes `bloom-off.png` (pyramid bloom at intensity 0) and `bloom-on.png` (intensity 0.15) to
 * <output-dir>, both 1280 x 720. Both go through the same composite into an `rgba8unorm-srgb` target,
 * which clamps to 1 and encodes sRGB on write. Then it prints the median frame time over 120 frames:
 *
 *   median frame ms (bloom off): <n>
 *   median frame ms (bloom on): <n>
 *   adapter: <name>
 *
 * A frame is the scene pass plus either the pyramid bloom (`encode`, 6 downsample + 5 upsample + 1
 * composite passes) or, for "off", a plain 1:1 copy of the scene into the output. The time is
 * wall-clock milliseconds from encoding the frame to the GPU finishing it (`gpu.settled()`), so it
 * includes submit latency; it is not a GPU timestamp.
 *
 * `pyramid-bloom.ts` imports its shaders as `.wgsl` modules, which Node cannot load, so the demo
 * bundles it with esbuild and the repository's WGSL transform first (the same transform the docs
 * app uses) and imports the result from `node_modules/.cache`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, effect, frame, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types.
const { DEFAULT_WAVES, gerstnerUniform } = (await import(
  new URL('../../gerstner-waves/gerstner.ts', import.meta.url).href
)) as typeof import('../../gerstner-waves/gerstner');
const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const WIDTH = 1280;
const HEIGHT = 720;
const POINT_SIZE = 0.12;
const PEAK = 8;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAPTURE_TIME = 1.5;
const INTENSITY_ON = 0.15;
const GRID = 256;
// Linear colour of the empty background, as in the gerstner-waves demo.
const BACKGROUND: [number, number, number, number] = [0.002, 0.006, 0.016, 1];

type Vec3 = [number, number, number];

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

/** Column-major view-projection for eye (0, 9, 22) looking at the origin, 45 degree vertical fov. */
function viewProjection(aspect: number): Float32Array {
  const eye: Vec3 = [0, 9, 22];
  const centre: Vec3 = [0, 0, 0];
  const up: Vec3 = [0, 1, 0];
  const near = 0.1;
  const far = 200;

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

/** Bundles `pyramid-bloom.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadPyramidBloom(): Promise<typeof import('../pyramid-bloom')> {
  const entry = fileURLToPath(new URL('../pyramid-bloom.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'pyramid-bloom-demo');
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
  const file = path.join(cache, `pyramid-bloom-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${file}`).href)) as typeof import('../pyramid-bloom');
  } finally {
    rmSync(file, { force: true });
  }
}

const { createPyramidBloom } = await loadPyramidBloom();

const sceneEntry = fileURLToPath(new URL('./scene.wgsl', import.meta.url));
const sceneShader = prepareShader(await resolveShader({ entry: sceneEntry }), sceneEntry);
// 1:1 copy used as the "bloom off" frame: the same scene pass, no pyramid.
const copyShader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
    return textureLoad(src, vec2i(position.xy), 0);
  }
`);

const gpu = await init();
try {
  const size: [number, number] = [WIDTH, HEIGHT];
  const scene = target(gpu, { size, format: 'rgba16float', clearColor: BACKGROUND, label: 'pyramid-bloom-demo-scene' });
  // An sRGB target clamps to 1 and stores the shader's linear output as sRGB; reading it back gives encoded bytes.
  const output = target(gpu, { size, format: 'rgba8unorm-srgb', label: 'pyramid-bloom-demo-output' });
  const particles = draw(gpu, {
    shader: sceneShader,
    vertices: 6,
    instances: GRID * GRID,
    label: 'pyramid-bloom-demo-particles',
  });
  particles.set({ waves: gerstnerUniform({ waves: DEFAULT_WAVES }) });
  const camera = viewProjection(WIDTH / HEIGHT);
  const setTime = (time: number) =>
    particles.set({ particles: { viewProjection: camera, time, pointSize: POINT_SIZE, peak: PEAK } });

  const bloom = createPyramidBloom(gpu, { size });
  const copy = effect(gpu, copyShader, { label: 'pyramid-bloom-demo-copy', set: { src: scene } });

  async function capture(name: string, intensity: number): Promise<void> {
    setTime(CAPTURE_TIME);
    bloom.set({ intensity });
    frame(gpu, (current) => {
      current.pass(scene, particles);
      bloom.encode(current, scene, output);
    });
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir!, name);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  mkdirSync(outputDir, { recursive: true });
  await capture('bloom-off.png', 0);
  await capture('bloom-on.png', INTENSITY_ON);

  bloom.set({ intensity: INTENSITY_ON });
  const timings = { off: [] as number[], on: [] as number[] };
  for (const mode of ['off', 'on'] as const) {
    for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
      const start = performance.now();
      setTime(index / 60);
      frame(gpu, (current) => {
        current.pass(scene, particles);
        if (mode === 'on') bloom.encode(current, scene, output);
        else current.pass(output, copy);
      });
      await gpu.settled();
      if (index >= WARMUP_FRAMES) timings[mode].push(performance.now() - start);
    }
  }
  console.log(`median frame ms (bloom off): ${median(timings.off).toFixed(3)}`);
  console.log(`median frame ms (bloom on): ${median(timings.on).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
} finally {
  gpu.dispose();
}
