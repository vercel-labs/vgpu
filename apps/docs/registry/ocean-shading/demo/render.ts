/**
 * Headless render of a Gerstner sea shaded with `ocean-shading`.
 *
 *   node apps/docs/registry/ocean-shading/demo/render.ts <output-dir>
 *
 * Writes `ocean-shading.png` and `ocean-shading-foam.png` (960 x 540) to <output-dir>: the same
 * sea under a two-colour gradient sky and a sun 10 degrees above the horizon, without foam and with
 * `foam = 0.5` everywhere. The camera looks towards the sun. The shader works in linear radiance at
 * the scale `sunLight ~ 1`; the PNG is that radiance clipped to 0..1 and encoded as sRGB, with no
 * exposure and no tone mapping, so the glitter is clipped. Prints, for the sea without foam:
 *
 *   largest value of the image: <n> at (<x>, <y>)      the sky's sun disc
 *   largest value of the sea: <n> at (<x>, <y>)        the unclamped specular
 *   median frame ms: <n>                               sky and sea, 120 frames after 10 of warm-up
 *   adapter: <name>
 *
 * The item has no pass of its own: the frame time is that of the demo's two draws, which is the upper
 * bound of what the item costs there. The sea fades its normal to up between 30 and 300 m, so the
 * waves smaller than a pixel do not turn the horizon into a speckle.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, frame, init, target } from 'vgpu/node';

// Node loads `.ts` files by their real name; the docs tsconfig does not allow that spelling in a
// static import, so load the sibling modules dynamically and keep their types.
const { oceanShadingUniform } = (await import(
  new URL('../ocean-shading.ts', import.meta.url).href
)) as typeof import('../ocean-shading');
const { DEFAULT_WAVES, gerstnerUniform } = (await import(
  new URL('../../gerstner-waves/gerstner.ts', import.meta.url).href
)) as typeof import('../../gerstner-waves/gerstner');

const WIDTH = 960;
const HEIGHT = 540;
const TIME = 0;
const SEA_VERTICES = 6 * 256 * 512;
const EYE: Vec3 = [0, 8, 0];
const LOOK_AT: Vec3 = [0, -5, -100];
const FOV_DEGREES = 45;
const NEAR = 0.5;
const FAR = 10000;
// The highest wave of the default Gerstner set is 1.13 m (contract section 8).
const CREST_HEIGHT = 1.0;
const WARMUP_FRAMES = 10;
const FRAMES = 120;

type Vec3 = [number, number, number];

const outputDir = process.argv[2];
if (!outputDir) {
  console.error('usage: node demo/render.ts <output-dir>');
  process.exit(2);
}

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

/** Column-major 4 x 4 product `a * b`. */
function multiply(a: number[], b: number[]): number[] {
  const result = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** Inverse of a column-major 4 x 4 matrix by Gauss-Jordan elimination with partial pivoting. */
function invert(matrix: number[]): number[] {
  const m = Array.from({ length: 4 }, (_, row) => [
    ...Array.from({ length: 4 }, (_, column) => matrix[column * 4 + row]!),
    ...Array.from({ length: 4 }, (_, column) => (column === row ? 1 : 0)),
  ]);
  for (let column = 0; column < 4; column++) {
    let pivot = column;
    for (let row = column + 1; row < 4; row++) {
      if (Math.abs(m[row]![column]!) > Math.abs(m[pivot]![column]!)) pivot = row;
    }
    [m[column], m[pivot]] = [m[pivot]!, m[column]!];
    const scale = m[column]![column]!;
    for (let k = 0; k < 8; k++) m[column]![k] = m[column]![k]! / scale;
    for (let row = 0; row < 4; row++) {
      if (row === column) continue;
      const factor = m[row]![column]!;
      for (let k = 0; k < 8; k++) m[row]![k] = m[row]![k]! - factor * m[column]![k]!;
    }
  }
  const result = new Array<number>(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) result[column * 4 + row] = m[row]![4 + column]!;
  }
  return result;
}

/** Column-major projection * view for `EYE` looking at `LOOK_AT`, WebGPU clip space (z in [0, 1]). */
function viewProjection(): number[] {
  const zAxis = normalize(sub(EYE, LOOK_AT));
  const xAxis = normalize(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, EYE), -dot(yAxis, EYE), -dot(zAxis, EYE), 1,
  ];
  const f = 1 / Math.tan((FOV_DEGREES * Math.PI) / 180 / 2);
  // prettier-ignore
  const projection = [
    f / (WIDTH / HEIGHT), 0, 0, 0,
    0, f, 0, 0,
    0, 0, FAR / (NEAR - FAR), -1,
    0, 0, (NEAR * FAR) / (NEAR - FAR), 0,
  ];
  return multiply(projection, view);
}

function adapterName(device: GPUDevice): string {
  const info = (device as GPUDevice & { adapterInfo?: Record<string, string> }).adapterInfo;
  if (!info) return 'unknown';
  const parts = [info.vendor, info.architecture, info.device, info.description].filter(Boolean);
  return parts.length ? parts.join(' ') : 'unknown';
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const srgb = (linear: number): number => {
  const c = Math.min(Math.max(linear, 0), 1);
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
};

function writePng(file: string, floats: Float32Array): void {
  const png = new PNG({ width: WIDTH, height: HEIGHT });
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    png.data[i * 4] = srgb(floats[i * 4]!);
    png.data[i * 4 + 1] = srgb(floats[i * 4 + 1]!);
    png.data[i * 4 + 2] = srgb(floats[i * 4 + 2]!);
    png.data[i * 4 + 3] = 255;
  }
  writeFileSync(file, PNG.sync.write(png));
  console.log(`wrote ${file}`);
}

function largest(floats: Float32Array): { value: number; x: number; y: number } {
  let best = { value: 0, x: 0, y: 0 };
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const value = Math.max(floats[i * 4]!, floats[i * 4 + 1]!, floats[i * 4 + 2]!);
    if (value > best.value) best = { value, x: i % WIDTH, y: Math.floor(i / WIDTH) };
  }
  return best;
}

const entryFile = fileURLToPath(new URL('./surface.wgsl', import.meta.url));
const shader = prepareShader(await resolveShader({ entry: entryFile }), entryFile);

const gpu = await init();
try {
  // HDR target: the specular is far above 1, and `readFloats` decodes the half floats.
  const output = target(gpu, { size: [WIDTH, HEIGHT], format: 'rgba16float', clearColor: [0, 0, 0, 1] });
  const sky = draw(gpu, { shader, vertices: 3, entry: { vertex: 'vs_sky', fragment: 'fs_sky' }, label: 'ocean-shading-sky' });
  const sea = draw(gpu, { shader, vertices: SEA_VERTICES, entry: { vertex: 'vs_main', fragment: 'fs_main' }, label: 'ocean-shading-sea' });

  const matrix = viewProjection();
  const scene = (foam: number) => ({
    viewProjection: Float32Array.from(matrix),
    inverseViewProjection: Float32Array.from(invert(matrix)),
    cameraPosition: EYE,
    time: TIME,
    foam,
  });
  sea.set({
    waves: gerstnerUniform({ waves: DEFAULT_WAVES }),
    shading: oceanShadingUniform({ crestHeight: CREST_HEIGHT }),
  });

  function draws(foam: number, withSky: boolean): void {
    sky.set({ scene: scene(foam) });
    sea.set({ scene: scene(foam) });
    frame(gpu, (current) => {
      if (withSky) {
        current.pass(output, sky);
        current.pass({ target: output, clear: false }, sea);
      } else {
        current.pass(output, sea);
      }
    });
  }

  async function render(foam: number, withSky: boolean): Promise<Float32Array> {
    draws(foam, withSky);
    return output.color.readFloats({ mipLevel: 0, region: 'all' });
  }

  mkdirSync(outputDir, { recursive: true });
  const plain = await render(0, true);
  writePng(path.join(outputDir, 'ocean-shading.png'), plain);
  const image = largest(plain);
  console.log(`largest value of the image: ${image.value.toFixed(2)} at (${image.x}, ${image.y})`);
  const seaOnly = largest(await render(0, false));
  console.log(`largest value of the sea: ${seaOnly.value.toFixed(2)} at (${seaOnly.x}, ${seaOnly.y})`);
  writePng(path.join(outputDir, 'ocean-shading-foam.png'), await render(0.5, true));

  // The whole demo frame (sky and sea), wall-clock around the draws and `gpu.settled()`. The item has no
  // pass: this is the cost of the 6 * 256 * 512 vertex sea with `oceanShadingColor` in every pixel.
  const timings: number[] = [];
  for (let index = 0; index < WARMUP_FRAMES + FRAMES; index++) {
    const start = performance.now();
    draws(0, true);
    await gpu.settled();
    if (index >= WARMUP_FRAMES) timings.push(performance.now() - start);
  }
  console.log(`median frame ms: ${median(timings).toFixed(3)}`);
  console.log(`adapter: ${adapterName(gpu.gpu)}`);
} finally {
  gpu.dispose();
}
