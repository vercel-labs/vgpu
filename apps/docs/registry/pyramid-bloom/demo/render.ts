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
 * `demo/picture.ts` (the scene and the bloom, also used by `render-thumbnail.ts`) imports `.wgsl`
 * modules, which Node cannot load, so the demo bundles it with esbuild and the repository's WGSL transform first (the same transform the docs
 * app uses) and imports the result from `node_modules/.cache`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { effect, frame, init } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load sibling modules dynamically and keep their types. `picture.ts` imports
// `.wgsl` files, which Node cannot load, so it is bundled first.
const { importBundled } = (await import(
  new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href
)) as { importBundled: (entry: URL, name: string) => Promise<unknown> };
const { createBloomOutput, createBloomPicture, CAPTURE_TIME, INTENSITY_ON } = (await importBundled(
  new URL('./picture.ts', import.meta.url),
  'pyramid-bloom-demo',
)) as typeof import('./picture');

const WIDTH = 1280;
const HEIGHT = 720;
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

// 1:1 copy used as the "bloom off" frame of the timings: the same scene pass, no pyramid.
const copyShader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
    return textureLoad(src, vec2i(position.xy), 0);
  }
`);

const gpu = await init();
try {
  const size: [number, number] = [WIDTH, HEIGHT];
  const output = createBloomOutput(gpu, size);
  const { scene, particles, bloom, setTime, dispose } = createBloomPicture(gpu, size);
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
  copy.dispose();
  dispose();
} finally {
  gpu.dispose();
}
