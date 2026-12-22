/**
 * The view of `ltc-area-lights`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the picture of
 * `./picture.ts` in a linear `rgba16float` target the size of the output, then encoded as sRGB
 * (`../../thumbnail-support/present.ts`).
 *
 * Browser-safe: it imports only `vgpu`, the item and the shared present.
 */
import type { PageOrbitOptions, PageOrbitView } from '../../page-support/orbit';
import { target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { TIME, createLtcPicture } from './picture';

/** The time of the card, seconds: the page's first frame. */
export const SPHERES_VIEW_TIME = TIME;

export interface SpheresView {
  /** Draws the picture at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds?: number, orbit?: PageOrbitView): void;
  /** The page's camera input: see `../../page-support/orbit.ts`. */
  readonly orbit: PageOrbitOptions;
  dispose(): void;
}

export async function createSpheresView(gpu: Gpu, output: Target | Surface): Promise<SpheresView> {
  const [width, height] = output.size;
  const linear = target(gpu, { size: [width, height], format: 'rgba16float', label: 'ltc-area-lights-linear' });
  const picture = await createLtcPicture(gpu);
  const present = createPresent(gpu);
  return {
    orbit: { pitch: [-0.12, 0.7], zoom: [0.6, 1.6] },
    encode(frame, current, time, _deltaSeconds, orbit) {
      const size = current.size;
      // The canvas resizes itself before the frame; the linear target follows it.
      if (linear.size[0] !== size[0] || linear.size[1] !== size[1]) linear.resize(size);
      picture.encode(frame, linear, time, orbit);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      picture.dispose();
      releaseTarget(linear);
    },
  };
}
