/**
 * The view of `raymarched-cloud-layer`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the demo's preview
 * weather (`./picture.ts`: the cloud layer over the sky of `sky-view-lut`, sun 20 degrees high and 40
 * to the right, coverage 0.6, the camera 4 m above the sea), looking up from the horizon (pitch 18
 * degrees instead of the preview's 8, so the sky fills the picture and the horizon sits a fifth above
 * the bottom, over a flat dark sea), with the wind moving the clouds.
 *
 * Browser-safe: it imports only `vgpu` and the items.
 */
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import type { Frame, Gpu, Surface, Target } from 'vgpu';

import { PREVIEW, PREVIEW_TIME, createCloudsPicture, type Capture } from './picture';

/**
 * Cloud seconds per page second. The item's wind moves the field a few metres per second, which
 * does not show from the ground in a few seconds; the page runs the clouds' clock faster.
 */
export const CLOUDS_TIME_SCALE = 30;

/** The page's sun, weather and camera: the preview's, pitched up so the sky fills most of the picture. */
export const CLOUDS_VIEW: Capture = { ...PREVIEW, name: 'page', pitch: 18 };

/** The time of the card, seconds of the page: the demo's preview, and the page's first frame. */
export const CLOUDS_VIEW_TIME = PREVIEW_TIME;

export interface CloudsView {
  /** Draws the sky and the clouds of `time` page seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds?: number, orbit?: PageOrbitView): void;
  /** The page looks around from the camera: see `../../page-support/orbit.ts`. */
  readonly orbit: PageOrbitOptions;
  dispose(): void;
}

export async function createCloudsView(gpu: Gpu, output: Target | Surface): Promise<CloudsView> {
  let size: readonly [number, number] = [...output.size];
  const picture = await createCloudsPicture(gpu, size, CLOUDS_VIEW);
  return {
    orbit: { mode: 'look', pitch: [-0.28, 1.1] },
    encode(frame, current, time, _deltaSeconds, orbit = NO_ORBIT) {
      // The shader tone maps and applies gamma itself: the output must not encode again.
      if (current.format.endsWith('-srgb')) throw new Error(`raymarched-cloud-layer view: the output format ${current.format} would encode the display values twice.`);
      // The canvas resizes itself before the frame; the clouds' texture and the camera follow it.
      if (current.size[0] !== size[0] || current.size[1] !== size[1]) {
        size = [...current.size];
        picture.resize(size);
      }
      // Look-mode yaw turns left, the capture's yaw turns right.
      picture.aim((orbit.pitch * 180) / Math.PI, (-orbit.yaw * 180) / Math.PI);
      picture.encode(frame, current, CLOUDS_VIEW_TIME + time * CLOUDS_TIME_SCALE);
    },
    dispose() {
      picture.dispose();
    },
  };
}
