/**
 * The view of `curl-noise`, drawn the same way by its page (`../page.tsx`, through `../../page-support/`)
 * and by its committed card (`../render-thumbnail.ts`): `flow.wgsl` in an HDR target the size of the
 * output, then encoded as sRGB (`../../thumbnail-support/present.ts`). Browser-safe.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import flowShader from './flow.wgsl';

/** The time of the card, seconds. */
export const FLOW_VIEW_TIME = 2;

export interface FlowView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createFlowView(gpu: Gpu, output: Target | Surface): Promise<FlowView> {
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const flow = effect(gpu, flowShader, { label: 'curl-noise-flow' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      flow.set({ view: { size: [size[0], size[1]], time, _pad: 0 } });
      frame.pass(picture, flow);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      flow.dispose();
      releaseTarget(picture);
    },
  };
}
