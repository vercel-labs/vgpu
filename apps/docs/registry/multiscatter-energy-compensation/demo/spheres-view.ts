/**
 * The view of `multiscatter-energy-compensation`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the picture of
 * `./picture.ts` in a linear `rgba16float` target the size of the output, then encoded as sRGB
 * (`../../thumbnail-support/present.ts`).
 *
 * Browser-safe: it imports only `vgpu`, the item and the shared present.
 */
import { target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { TIME, createMultiscatterPicture } from './picture';

/** The time of the card, seconds: the page's first frame. */
export const SPHERES_VIEW_TIME = TIME;

export interface SpheresView {
  /** Draws the picture at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createSpheresView(gpu: Gpu, output: Target | Surface): Promise<SpheresView> {
  const [width, height] = output.size;
  const linear = target(gpu, { size: [width, height], format: 'rgba16float', label: 'multiscatter-linear' });
  const picture = await createMultiscatterPicture(gpu);
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      // The canvas resizes itself before the frame; the linear target follows it.
      if (linear.size[0] !== size[0] || linear.size[1] !== size[1]) linear.resize(size);
      picture.encode(frame, linear, time);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      picture.dispose();
      releaseTarget(linear);
    },
  };
}
