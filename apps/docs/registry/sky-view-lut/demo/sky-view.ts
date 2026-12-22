/**
 * The view of `sky-view-lut`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the demo's sky and sun
 * disc looking at the horizon towards the sun (`./picture.ts`), with the sun travelling slowly from
 * 40 degrees high to 6 degrees below the horizon and back, tone mapped by the demo's shader, over a
 * flat dark sea below the horizon.
 *
 * Browser-safe: it imports only `vgpu` and the item.
 */
import type { Frame, Gpu, Surface, Target } from 'vgpu';

import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { CAPTURES, createSkyPicture } from './picture';

/**
 * Camera pitch, degrees up: with the 70 degree view the horizon sits a third of the picture above the
 * bottom (tan 13 / tan 35 = 0.33 of the half height below the centre), so the sky dominates.
 */
const PITCH = 13;

/** Highest and lowest sun, degrees; 40 is near the top of the 70 degree view pitched 13 up. */
const HIGHEST = 40;
const LOWEST = -6;
/** Seconds for the sun to go down and back up. */
const PERIOD = 40;

const MIDDLE = (HIGHEST + LOWEST) / 2;
const SWING = (HIGHEST - LOWEST) / 2;

/** Sun elevation at `time` seconds, degrees: highest at 0, lowest at half the period. */
export function sunElevation(time: number): number {
  return MIDDLE + SWING * Math.cos((2 * Math.PI * time) / PERIOD);
}

/** The card's time, seconds: the first time the sun is 10 degrees high, the elevation of the previous card. */
export const SKY_VIEW_TIME = (Math.acos((10 - MIDDLE) / SWING) * PERIOD) / (2 * Math.PI);

/**
 * Exposure by elevation, linear between the demo's captures (8 at 60 degrees, 10 at 10, 14 at 2), then
 * up to 40 at the lowest sun so the twilight sky stays readable.
 */
const EXPOSURES: readonly (readonly [number, number])[] = [
  ...CAPTURES.map((capture) => [capture.elevation, capture.exposure] as const),
  [LOWEST, 40] as const,
].sort((a, b) => b[0] - a[0]);

export function exposureAt(elevation: number): number {
  const first = EXPOSURES[0]!;
  if (elevation >= first[0]) return first[1];
  for (let index = 1; index < EXPOSURES.length; index++) {
    const [high, highExposure] = EXPOSURES[index - 1]!;
    const [low, lowExposure] = EXPOSURES[index]!;
    if (elevation >= low) return lowExposure + ((elevation - low) / (high - low)) * (highExposure - lowExposure);
  }
  return EXPOSURES[EXPOSURES.length - 1]![1];
}

export interface SkyView {
  /** Draws the sky with the sun of `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds?: number, orbit?: PageOrbitView): void;
  /** The page looks around from the observer: see `../../page-support/orbit.ts`. */
  readonly orbit: PageOrbitOptions;
  dispose(): void;
}

export async function createSkyView(gpu: Gpu, output: Target | Surface): Promise<SkyView> {
  const [width, height] = output.size;
  const picture = await createSkyPicture(gpu, width / height, sunElevation(0));
  return {
    orbit: { mode: 'look', pitch: [-0.3, 1.2] },
    encode(frame, current, time, _deltaSeconds, orbit = NO_ORBIT) {
      // The shader tone maps and applies gamma itself: the output must not encode again.
      if (current.format.endsWith('-srgb')) throw new Error(`sky-view-lut view: the output format ${current.format} would encode the display values twice.`);
      const elevation = sunElevation(time);
      // Look-mode yaw turns left, the picture's azimuth turns right.
      const degrees = 180 / Math.PI;
      picture.set(elevation, exposureAt(elevation), current.size[0] / current.size[1], PITCH + orbit.pitch * degrees, -orbit.yaw * degrees);
      picture.sky.encode(frame);
      frame.pass(current, picture.view);
    },
    dispose() {
      picture.dispose();
    },
  };
}
