/**
 * The view of `improved-perlin-noise`, drawn the same way by its page (`../page.tsx`, through `../../page-support/`)
 * and by its committed card (`../render-thumbnail.ts`): `panels.wgsl` in an HDR target the size of the
 * output, then encoded as sRGB (`../../thumbnail-support/present.ts`). Browser-safe.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import panelsShader from './panels.wgsl';

/** The time of the card, seconds. */
export const PANELS_VIEW_TIME = 2;

export interface PanelsView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createPanelsView(gpu: Gpu, output: Target | Surface): Promise<PanelsView> {
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const panels = effect(gpu, panelsShader, { label: 'improved-perlin-noise-panels' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      panels.set({ view: { size: [size[0], size[1]], time, _pad: 0 } });
      frame.pass(picture, panels);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      panels.dispose();
      releaseTarget(picture);
    },
  };
}
