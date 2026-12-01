/**
 * Headless render of the Gerstner particle ocean.
 *
 *   node apps/docs/registry/gerstner-waves/demo/render.ts <output-dir>
 *
 * Writes `particles-t0.0s.png` and `particles-t1.5s.png` (1280 x 720) to <output-dir>, then prints
 * the median frame time over 120 frames and the adapter name:
 *
 *   median frame ms: <n>
 *   adapter: <name>
 *
 * The frame time is wall-clock milliseconds from encoding one frame to the GPU finishing it
 * (`gpu.settled()`), so it includes submit latency; it is not a GPU timestamp.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load the sibling module dynamically and keep its types.
const { DEFAULT_WAVES, gerstnerUniform } = (await import(
  new URL('../gerstner.ts', import.meta.url).href
)) as typeof import('../gerstner');

const WIDTH = 1280;
const HEIGHT = 720;
const GRID = 256;
const POINT_SIZE = 0.12;
const FRAMES = 120;
const WARMUP_FRAMES = 10;
const CAPTURE_TIMES = [0, 1.5];
// Linear colour of the empty background; the sRGB target encodes it on write.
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

const entry = fileURLToPath(new URL('./particles.wgsl', import.meta.url));
const shader = prepareShader(await resolveShader({ entry }), entry);

const gpu = await init();
try {
  // An sRGB target stores the shader's linear output as sRGB; reading it back gives encoded bytes.
  const output = target(gpu, {
    size: [WIDTH, HEIGHT],
    format: 'rgba8unorm-srgb',
    clearColor: BACKGROUND,
  });
  const particles = draw(gpu, { shader, vertices: 6, instances: GRID * GRID, label: 'gerstner-particles' });
  particles.set({
    waves: gerstnerUniform({ waves: DEFAULT_WAVES }),
    particles: { viewProjection: viewProjection(WIDTH / HEIGHT), time: 0, pointSize: POINT_SIZE },
  });

  mkdirSync(outputDir, { recursive: true });
  for (const time of CAPTURE_TIMES) {
    particles.set({
      particles: { viewProjection: viewProjection(WIDTH / HEIGHT), time, pointSize: POINT_SIZE },
    });
    particles.draw(output);
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const png = new PNG({ width: WIDTH, height: HEIGHT });
    png.data.set(pixels);
    const file = path.join(outputDir, `particles-t${time.toFixed(1)}s.png`);
    writeFileSync(file, PNG.sync.write(png));
    console.log(`wrote ${file}`);
  }

  const durations: number[] = [];
  for (let frame = 0; frame < WARMUP_FRAMES + FRAMES; frame++) {
    const time = frame / 60;
    const start = performance.now();
    particles.set({
      particles: { viewProjection: viewProjection(WIDTH / HEIGHT), time, pointSize: POINT_SIZE },
    });
    particles.draw(output);
    await gpu.settled();
    if (frame >= WARMUP_FRAMES) durations.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(durations).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
} finally {
  gpu.dispose();
}
