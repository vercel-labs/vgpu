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
 *
 * It then writes `ocean-shading-filtered-glitter.png` (1280 x 720): the same flat sea, whose normals come
 * from the three fields of `fft-ocean` (`filtered-glitter.wgsl`), seen from 20 m towards a sun 8 degrees up,
 * in three panels of 427 pixels at one instant (t = 20 s). Left, "A  SPARKLE": the two small fields drawn
 * at full strength everywhere. A still cannot show flicker: the speckle is what moves from frame to frame.
 * Middle, "B  FADED: TOO SMOOTH": the small fields faded as a pixel outgrows their texels, the glitter a
 * mirror's. Right, "C  FADED + FILTERED ROUGHNESS": the same fade, and the slope variance of what was faded
 * (`fftOceanCascadesSlopeVariance`, `fftOceanCascadesLostVariance`) widens the highlight
 * (`oceanShadingFilteredRoughness`). Linear radiance, clipped and encoded as sRGB like the other pictures.
 * Prints the mean luminance of each panel.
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
// static import, so load the sibling modules dynamically and keep their types.
const { oceanShadingUniform } = (await import(
  new URL('../ocean-shading.ts', import.meta.url).href
)) as typeof import('../ocean-shading');
const { DEFAULT_WAVES, gerstnerUniform } = (await import(
  new URL('../../gerstner-waves/gerstner.ts', import.meta.url).href
)) as typeof import('../../gerstner-waves/gerstner');

const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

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

// --- The filtered glitter picture ------------------------------------------------------------------

const GLITTER_WIDTH = 1280;
const GLITTER_HEIGHT = 720;
const GLITTER_PANELS = 3;
/** Every panel is rendered at this width; the last one loses its right-most column to make 1280. */
const GLITTER_PANEL_WIDTH = Math.ceil(GLITTER_WIDTH / GLITTER_PANELS);
const GLITTER_EYE: Vec3 = [0, 20, 0];
const GLITTER_SUN_ELEVATION = 8;
const GLITTER_PITCH = -8;
const GLITTER_TIME = 20;
const GLITTER_HEIGHT_SCALE = 34;
const GLITTER_LABELS = ['A  SPARKLE', 'B  FADED: TOO SMOOTH', 'C  FADED + FILTERED ROUGHNESS'] as const;

/** Bundles `fft-ocean.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadFftOcean(): Promise<typeof import('../../fft-ocean/fft-ocean')> {
  const entry = fileURLToPath(new URL('../../fft-ocean/fft-ocean.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'ocean-shading-demo');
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
    return (await import(new URL(`file://${file}`).href)) as typeof import('../../fft-ocean/fft-ocean');
  } finally {
    rmSync(file, { force: true });
  }
}

/** Column-major inverse of projection * view for an eye at `GLITTER_EYE` pitched by `GLITTER_PITCH` degrees, looking down -z. */
function glitterInverseViewProjection(aspect: number): number[] {
  const pitch = (GLITTER_PITCH * Math.PI) / 180;
  const lookAt: Vec3 = [0, GLITTER_EYE[1] + Math.sin(pitch) * 100, -Math.cos(pitch) * 100];
  const zAxis = normalize(sub(GLITTER_EYE, lookAt));
  const xAxis = normalize(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, GLITTER_EYE), -dot(yAxis, GLITTER_EYE), -dot(zAxis, GLITTER_EYE), 1,
  ];
  const f = 1 / Math.tan((FOV_DEGREES * Math.PI) / 180 / 2);
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, FAR / (NEAR - FAR), -1,
    0, 0, (NEAR * FAR) / (NEAR - FAR), 0,
  ];
  return invert(multiply(projection, view));
}

/** A 5 x 7 bitmap font for the labels; every row is five characters, `#` is a lit pixel. */
const FONT: Record<string, string[]> = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  ':': ['.....', '..#..', '..#..', '.....', '..#..', '..#..', '.....'],
};

/** Draws `text` in white on a black bar, at (x, y) of an RGBA image of `width` pixels, each font pixel `scale` pixels wide. */
function drawLabel(data: Buffer, width: number, x: number, y: number, text: string, scale: number): void {
  const set = (px: number, py: number, value: number) => {
    const at = (py * width + px) * 4;
    data[at] = data[at + 1] = data[at + 2] = value;
  };
  const advance = 6 * scale;
  for (let py = y - 2 * scale; py < y + 9 * scale; py++) {
    for (let px = x - 2 * scale; px < x + text.length * advance + scale; px++) set(px, py, 0);
  }
  [...text].forEach((character, index) => {
    const glyph = FONT[character];
    if (!glyph) throw new Error(`demo font has no glyph for ${JSON.stringify(character)}`);
    glyph.forEach((row, line) => {
      [...row].forEach((cell, column) => {
        if (cell !== '#') return;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) set(x + index * advance + column * scale + dx, y + line * scale + dy, 255);
        }
      });
    });
  });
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

  // --- The filtered glitter: three panels of one flat sea, normals from the three fields of `fft-ocean` ---
  const { createFftOceanCascades, fftOceanCascadesSlopeVariance, fftOceanCascadesUniform } = await loadFftOcean();
  const glitterEntry = fileURLToPath(new URL('./filtered-glitter.wgsl', import.meta.url));
  const glitterShader = prepareShader(await resolveShader({ entry: glitterEntry }), glitterEntry);
  const cascades = await createFftOceanCascades(gpu);
  const glitterPasses: ReturnType<typeof draw>[] = [];
  try {
    const variance = fftOceanCascadesSlopeVariance(cascades, { height: GLITTER_HEIGHT_SCALE });
    const elevation = (GLITTER_SUN_ELEVATION * Math.PI) / 180;
    const panels = GLITTER_LABELS.map((_, mode) => {
      const pass = draw(gpu, { shader: glitterShader, vertices: 3, label: `ocean-shading-filtered-glitter-${mode}` });
      pass.set({
        sea: fftOceanCascadesUniform(cascades, { height: GLITTER_HEIGHT_SCALE }),
        field0: cascades.cascades[0].texture,
        field1: cascades.cascades[1].texture,
        field2: cascades.cascades[2].texture,
        fieldSampler: cascades.sampler,
        shading: oceanShadingUniform(),
        scene: {
          inverseViewProjection: Float32Array.from(glitterInverseViewProjection(GLITTER_PANEL_WIDTH / GLITTER_HEIGHT)),
          cameraPosition: GLITTER_EYE,
          skyStrength: 1,
          sunDirection: [0, Math.sin(elevation), -Math.cos(elevation)],
          mode,
          sunLight: [1, 1, 1],
          slopeVariance: variance,
          viewport: [GLITTER_PANEL_WIDTH, GLITTER_HEIGHT],
        },
      });
      glitterPasses.push(pass);
      return { pass, output: target(gpu, { size: [GLITTER_PANEL_WIDTH, GLITTER_HEIGHT], format: 'rgba16float', clearColor: [0, 0, 0, 1] }) };
    });
    frame(gpu, (current) => {
      cascades.encode(current, GLITTER_TIME);
      for (const { pass, output: panel } of panels) current.pass(panel, pass);
    });
    const images = await Promise.all(panels.map(({ output: panel }) => panel.color.readFloats({ mipLevel: 0, region: 'all' })));
    const picture = new PNG({ width: GLITTER_WIDTH, height: GLITTER_HEIGHT });
    images.forEach((image, panel) => {
      let sum = 0;
      for (let y = 0; y < GLITTER_HEIGHT; y++) {
        for (let x = 0; x < GLITTER_PANEL_WIDTH; x++) {
          const column = panel * GLITTER_PANEL_WIDTH + x;
          if (column >= GLITTER_WIDTH) continue;
          const source = (y * GLITTER_PANEL_WIDTH + x) * 4;
          const target = (y * GLITTER_WIDTH + column) * 4;
          for (let channel = 0; channel < 3; channel++) picture.data[target + channel] = srgb(image[source + channel]!);
          picture.data[target + 3] = 255;
          sum += 0.2126 * image[source]! + 0.7152 * image[source + 1]! + 0.0722 * image[source + 2]!;
        }
      }
      console.log(`filtered glitter, panel ${'ABC'[panel]}: mean luminance ${(sum / (GLITTER_PANEL_WIDTH * GLITTER_HEIGHT)).toFixed(4)}`);
    });
    // A two pixel dark line between panels, and the labels.
    for (let panel = 1; panel < GLITTER_PANELS; panel++) {
      for (let y = 0; y < GLITTER_HEIGHT; y++) {
        for (let dx = -1; dx <= 0; dx++) {
          const at = (y * GLITTER_WIDTH + panel * GLITTER_PANEL_WIDTH + dx) * 4;
          picture.data[at] = picture.data[at + 1] = picture.data[at + 2] = 0;
        }
      }
    }
    GLITTER_LABELS.forEach((label, panel) => drawLabel(picture.data, GLITTER_WIDTH, panel * GLITTER_PANEL_WIDTH + 12, 12, label, 2));
    const file = path.join(outputDir, 'ocean-shading-filtered-glitter.png');
    writeFileSync(file, PNG.sync.write(picture));
    console.log(`wrote ${file}`);
  } finally {
    for (const pass of glitterPasses) pass.dispose();
    cascades.dispose();
  }
} finally {
  gpu.dispose();
}
