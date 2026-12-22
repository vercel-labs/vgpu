/**
 * The view of `ray-primitive-intersections`, drawn the same way by its page (`../page.tsx`, through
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
import { TIME, createScenePicture } from './picture';

/** The time of the card, seconds: the page's first frame. */
export const SCENE_VIEW_TIME = TIME;

export interface SceneView {
  /** Draws the picture at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds?: number, orbit?: PageOrbitView): void;
  /** The page's camera input: see `../../page-support/orbit.ts`. */
  readonly orbit: PageOrbitOptions;
  dispose(): void;
}

export async function createSceneView(gpu: Gpu, output: Target | Surface): Promise<SceneView> {
  const [width, height] = output.size;
  const linear = target(gpu, { size: [width, height], format: 'rgba16float', label: 'ray-primitive-intersections-linear' });
  const picture = createScenePicture(gpu);
  const present = createPresent(gpu);
  return {
    orbit: { pitch: [-0.45, 0.75], zoom: [0.55, 1.8] },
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
