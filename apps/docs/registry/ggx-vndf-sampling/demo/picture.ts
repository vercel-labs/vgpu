/**
 * What `ggx-vndf-sampling` draws on its page and its card (`lobes.wgsl`): discs of the reflection density
 * for three view angles and five roughnesses, with sampled directions on top, in linear sRGB, into a
 * target the caller presents.
 */
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import lobesShader from './lobes.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface LobesPicture {
  /** Draws the discs at `time` seconds (the sample set drifts) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createLobesPicture(gpu: Gpu): LobesPicture {
  const view = effect(gpu, lobesShader, { label: 'ggx-vndf-sampling-lobes' });
  return {
    encode(frame, output, time) {
      view.set({ lobes: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
