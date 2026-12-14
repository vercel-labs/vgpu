import { shorelineUniform } from '../shoreline';
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import shoreShader from './shore.wgsl';

/** The time of the card, seconds. */
export const SHORE_VIEW_TIME = 3;

export interface ShoreView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createShoreView(gpu: Gpu, output: Target | Surface): Promise<ShoreView> {
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const shore = effect(gpu, shoreShader, { label: 'shoreline-mask-shore' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      shore.set({ options: shorelineUniform(), view: { size: [size[0], size[1]], time } });
      frame.pass(picture, shore);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      shore.dispose();
      releaseTarget(picture);
    },
  };
}
