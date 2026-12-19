/**
 * The preview of `realistic-ocean`: the hero view of `demo/render.ts` (sun 5 degrees above the horizon,
 * camera 3 m up looking 9 degrees to the side of the sun, 3 degrees down), after 6 simulated seconds at
 * 60 frames per second from a fresh foam map: the foam needs history, so `meta.thumb.warmupFrames` frames
 * run first. Pre-rendered and committed (`pnpm --filter docs registry:thumbs`); nothing runs the shader
 * to show it.
 *
 * The hero numbers repeat those of `SCENES` in `demo/render.ts`, which is a script and exports nothing.
 */
import { frame, target, type Gpu, type Target } from 'vgpu';

import { createPresent } from '../../thumbnail-support/present';
import { createRealisticOcean } from './realistic-ocean';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

type Vec3 = [number, number, number];

const HERO = { elevation: 5, height: 3, side: 9, pitch: -3 };
/** Azimuth of the sun, degrees from -z towards +x. */
const SUN_AZIMUTH = 0;
const FPS = 60;
const SECONDS = 6;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Unit vector at `elevation` above the horizon and `azimuth` from -z towards +x. */
function direction(elevation: number, azimuth: number): Vec3 {
  const e = radians(elevation);
  const a = radians(azimuth);
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const dt = options.dt ?? 1 / FPS;
  const warmup = Math.max(0, options.warmupFrames ?? SECONDS * FPS);
  const look = direction(HERO.pitch, SUN_AZIMUTH + HERO.side);
  const camera = {
    position: [0, HERO.height, 0] as Vec3,
    target: [look[0] * 100, HERO.height + look[1] * 100, look[2] * 100] as Vec3,
  };
  // The item writes linear radiance: an sRGB target encodes it, then `present` copies the bytes.
  const picture = target(gpu, { size: output.size, format: 'rgba8unorm-srgb', label: 'realistic-ocean-thumbnail' });
  const ocean = await createRealisticOcean(gpu, { size: output.size, sunDirection: direction(HERO.elevation, SUN_AZIMUTH) });
  const present = createPresent(gpu);
  try {
    // Frame 0 has no previous frame (delta 0); the last one, at `warmup * dt` seconds, is the picture.
    for (let index = 0; index <= warmup; index++) {
      frame(gpu, (current) => {
        ocean.encode(current, { time: index * dt, deltaSeconds: index === 0 ? 0 : dt, camera }, picture);
        if (index === warmup) present.encode(current, output, picture);
      });
    }
    await gpu.settled();
  } finally {
    present.dispose();
    ocean.dispose();
  }
}
