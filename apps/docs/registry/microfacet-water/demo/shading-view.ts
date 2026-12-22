/**
 * The view of `microfacet-water`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`). The item is functions
 * with no output of its own, so it is shown on the demo's surface (`./picture.ts`): the Gerstner
 * sea under the gradient sky and a sun 10 degrees above the horizon, camera fixed, waves moving. The
 * radiance goes into an HDR target the size of the output, then is clamped to 0..1 and encoded as
 * sRGB (`../../thumbnail-support/present.ts`), like the demo's own PNG.
 *
 * Browser-safe: it imports only `vgpu`, the items and the shared present.
 */
import type { Frame, Gpu, Surface, Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { TIME, createShadingPicture, createShadingTarget } from './picture';

/** The time of the card, seconds: the demo's picture, and the page's first frame. */
export const SHADING_VIEW_TIME = TIME;

export interface ShadingView {
  /** Draws the sea at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createShadingView(gpu: Gpu, output: Target | Surface): Promise<ShadingView> {
  const [width, height] = output.size;
  const radiance = createShadingTarget(gpu, [width, height]);
  const picture = createShadingPicture(gpu, width / height);
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      // The canvas resizes itself before the frame; the HDR target follows it.
      if (radiance.size[0] !== size[0] || radiance.size[1] !== size[1]) radiance.resize(size);
      picture.encode(frame, radiance, 0, true, time, size[0] / size[1]);
      present.encode(frame, current, radiance);
    },
    dispose() {
      present.dispose();
      picture.dispose();
      releaseTarget(radiance);
    },
  };
}
