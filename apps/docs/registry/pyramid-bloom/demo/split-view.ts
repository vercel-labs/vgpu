/**
 * The view of `pyramid-bloom`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): a before/after split
 * in one picture. A few bright points and shapes on black, mirrored about the middle
 * (`./split-scene.wgsl`), go into an `rgba16float` target; the left half shows that scene as it is
 * (sharp points), the right half the same scene through the bloom at intensity 0.15 (`INTENSITY_ON`,
 * the demo's "on"), so the same points are seen with their glow. Intensity 0 is the input itself
 * (`output = mix(input, bloom, intensity)`), so the left half needs no second bloom. Both are
 * clamped to 0..1 and encoded as sRGB (`../../thumbnail-support/present.ts`), split by a thin mid
 * grey line.
 *
 * Browser-safe: it imports only `vgpu`, the item and the shared present.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createPyramidBloom, type PyramidBloom } from '../pyramid-bloom';
import { CAPTURE_TIME, INTENSITY_ON } from './picture';
import sceneShader from './split-scene.wgsl';

/** The time of the card, seconds (the demo's capture time). */
export const SPLIT_VIEW_TIME = CAPTURE_TIME;

/** Width of the line between the halves, pixels, and its grey (display value, 0.5 is mid grey). */
const DIVIDER = 2;
const DIVIDER_GREY = 0.5;

/** Smallest output side the pyramid accepts: its first level is half the input and at least 2 px. */
const MIN_SIDE = 4;

export interface SplitView {
  /** Draws the split at `time` seconds over the whole `output`; draws nothing while a side is under 4 px. */
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

interface Resources {
  readonly scene: Target;
  readonly bloomed: Target;
  readonly bloom: PyramidBloom;
}

export async function createSplitView(gpu: Gpu, _output: Target | Surface): Promise<SplitView> {
  const shapes = effect(gpu, sceneShader, { label: 'pyramid-bloom-split-shapes' });
  const present = createPresent(gpu);
  // Created at the first frame large enough, then resized with the canvas.
  let resources: Resources | undefined;
  const resourcesFor = (size: readonly [number, number]): Resources => {
    if (!resources) {
      resources = {
        scene: target(gpu, { size, format: 'rgba16float', clearColor: [0, 0, 0, 1], label: 'pyramid-bloom-split-scene' }),
        bloomed: target(gpu, { size, format: 'rgba16float', label: 'pyramid-bloom-split-bloomed' }),
        bloom: createPyramidBloom(gpu, { size, intensity: INTENSITY_ON }),
      };
    } else if (resources.scene.size[0] !== size[0] || resources.scene.size[1] !== size[1]) {
      // The canvas resizes itself before the frame; the targets and the pyramid follow it.
      resources.scene.resize(size);
      resources.bloomed.resize(size);
      resources.bloom.resize(size);
    }
    return resources;
  };
  return {
    encode(frame, current, time) {
      const [width, height] = current.size;
      if (width < MIN_SIDE || height < MIN_SIDE) return;
      const { scene, bloomed, bloom } = resourcesFor([width, height]);
      shapes.set({ settings: { resolution: [width, height], time, _pad: 0 } });
      frame.pass(scene, shapes);
      bloom.encode(frame, scene, bloomed);
      present.encode(frame, current, scene, bloomed, { split: Math.round(width / 2), divider: DIVIDER, dividerGrey: DIVIDER_GREY });
    },
    dispose() {
      present.dispose();
      shapes.dispose();
      if (resources) {
        resources.bloom.dispose();
        releaseTarget(resources.scene);
        releaseTarget(resources.bloomed);
      }
    },
  };
}
