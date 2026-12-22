/**
 * The view of `owen-scrambled-sobol`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): `points.wgsl` fills the
 * first 1024 points once, `dots.wgsl` draws the first `shown` of them in an HDR target, then it is encoded
 * as sRGB (`../../thumbnail-support/present.ts`). The count doubles every 1.5 s from 1 to 1024, then
 * starts again. Browser-safe.
 */
import { compute, effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import dotsShader from './dots.wgsl';
import pointsShader from './points.wgsl';

const MAX_POINTS = 1024;

/** The time of the card, seconds: 256 points. */
export const DOTS_VIEW_TIME = 12.2;

/** Points shown at `time`: 1, 2, 4 ... 1024, a step every 1.5 s, then again. */
export function shownAt(time: number): number {
  return 2 ** (Math.floor(time / 1.5) % 11);
}

export interface DotsView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createDotsView(gpu: Gpu, output: Target | Surface): Promise<DotsView> {
  const points = storage(gpu, MAX_POINTS * 16, 'read-write');
  const random = storage(gpu, MAX_POINTS * 8, 'read-write');
  const fill = compute(gpu, pointsShader, { label: 'owen-scrambled-sobol-points', set: { count: { value: MAX_POINTS }, points, random } });
  fill.dispatch(MAX_POINTS / 64);
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const dots = effect(gpu, dotsShader, { label: 'owen-scrambled-sobol-dots', set: { points, random } });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      dots.set({ view: { size: [size[0], size[1]], shown: shownAt(time), _pad: 0 } });
      frame.pass(picture, dots);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      dots.dispose();
      fill.dispose();
      releaseTarget(picture);
      // The public StorageBuffer type has no destroy; the buffers implement it (as release-target does for targets).
      for (const buffer of [points, random]) (buffer as { destroy?: () => void }).destroy?.();
    },
  };
}
