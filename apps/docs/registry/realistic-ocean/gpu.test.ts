/**
 * The realistic-ocean picture on the native adapter, at 320 x 180 after 1 s at 60 frames per second
 * (golden hour: sun 8 degrees up, camera 4 m up looking 20 degrees to its side, 4 degrees down):
 * every HDR pixel is finite, the sky (top quarter) and the water (bottom quarter) are neither
 * black nor white after tone mapping, and the same time and history give the same bytes.
 * Skipped with a message when no native adapter can be acquired.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';

import { createRealisticOcean, type RealisticOcean, type RealisticOceanCamera } from './realistic-ocean';

type NodeGpu = Awaited<ReturnType<typeof init>>;

const SIZE: [number, number] = [320, 180];
const FRAMES = 60;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const direction = (elevation: number, azimuth: number): [number, number, number] => [
  Math.cos(radians(elevation)) * Math.sin(radians(azimuth)),
  Math.sin(radians(elevation)),
  -Math.cos(radians(elevation)) * Math.cos(radians(azimuth)),
];
const look = direction(-4, 20);
const CAMERA: RealisticOceanCamera = { position: [0, 4, 0], target: [look[0] * 100, 4 + look[1] * 100, look[2] * 100] };

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

/** Forgets the foam and runs FRAMES frames from t = 0; returns the HDR floats and the output bytes. */
async function run(g: NodeGpu, ocean: RealisticOcean, output: ReturnType<typeof target>) {
  ocean.reset();
  for (let index = 0; index < FRAMES; index++) {
    frame(g, (current) =>
      ocean.encode(current, { time: index / 60, deltaSeconds: index === 0 ? 0 : 1 / 60, camera: CAMERA }, output),
    );
  }
  const hdr = await ocean.hdr.color.readFloats({ mipLevel: 0, region: 'all' });
  const bytes = await output.color.read({ mipLevel: 0, region: 'all' });
  return { hdr, bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice() };
}

/** Mean of the RGB channels (0..1) of rows [from, to) of an RGBA8 image. */
function meanRows(bytes: Uint8Array, from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (let y = from; y < to; y++) {
    for (let x = 0; x < SIZE[0]; x++) {
      const i = (y * SIZE[0] + x) * 4;
      sum += bytes[i]! + bytes[i + 1]! + bytes[i + 2]!;
      count += 3;
    }
  }
  return sum / count / 255;
}

it('renders a finite, exposed and repeatable golden-hour picture', async (context) => {
  // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
  if (!gpu && process.env.VGPU_DOCKER_TEST) throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
  if (!gpu) context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the picture test was skipped, not run`);
  const g = gpu!;
  const output = target(g, { size: SIZE, format: 'rgba8unorm-srgb' });
  const ocean = await createRealisticOcean(g, { size: SIZE, sunDirection: direction(8, 0) });
  try {
    const first = await run(g, ocean, output);
    let nonFinite = 0;
    for (const value of first.hdr) if (!Number.isFinite(value)) nonFinite++;
    expect(nonFinite).toBe(0);

    const quarter = SIZE[1] / 4;
    const sky = meanRows(first.bytes, 0, quarter);
    const water = meanRows(first.bytes, SIZE[1] - quarter, SIZE[1]);
    expect(sky).toBeGreaterThan(0.02);
    expect(sky).toBeLessThan(0.95);
    expect(water).toBeGreaterThan(0.02);
    expect(water).toBeLessThan(0.95);
    // The water near the camera is darker than the sky.
    expect(water).toBeLessThan(sky);

    const second = await run(g, ocean, output);
    expect(Buffer.from(second.bytes).equals(Buffer.from(first.bytes))).toBe(true);
  } finally {
    ocean.dispose();
  }
  // 120 frames of the whole picture (three FFT cascades, clouds, bloom) on llvmpipe, the CPU renderer of
  // the docker-gpu job: 34 to 59 s in passing runs, and past the old 60 s limit on a busy day, growing with
  // the jobs sharing the runner. On a hardware adapter it takes under a second.
}, 180_000);
