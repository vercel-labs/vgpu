/**
 * The view of `filmic-tone-curves`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the raw output of each
 * curve on exposure ramps (`./curves.wgsl`), the hues turning slowly over time. The display values go
 * into an HDR target the size of the output, then are encoded as sRGB
 * (`../../thumbnail-support/present.ts`).
 *
 * Browser-safe: it imports only `vgpu`, the item and the shared present.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import curvesShader from './curves.wgsl';

/** The time of the card, seconds: the page's first frame. */
export const CURVES_VIEW_TIME = 0;

export interface CurvesView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createCurvesView(gpu: Gpu, output: Target | Surface): Promise<CurvesView> {
  const display = target(gpu, { size: output.size, format: 'rgba16float' });
  const curves = effect(gpu, curvesShader, { label: 'filmic-tone-curves-view' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (display.size[0] !== size[0] || display.size[1] !== size[1]) display.resize(size);
      curves.set({ view: { size: [size[0], size[1]], time, _pad0: 0 } });
      frame.pass(display, curves);
      present.encode(frame, current, display);
    },
    dispose() {
      present.dispose();
      curves.dispose();
      releaseTarget(display);
    },
  };
}
