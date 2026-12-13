/**
 * What `ggx-microfacet-brdf` draws on its page and its card (`spheres.wgsl`): three rows of spheres
 * (plastic, gold, brushed metal) from smooth to rough, in display-linear values, into a target the
 * caller presents.
 */
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import spheresShader from './spheres.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface SpheresPicture {
  /** Draws the spheres at `time` seconds (the key light swings) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createSpheresPicture(gpu: Gpu): SpheresPicture {
  const view = effect(gpu, spheresShader, { label: 'ggx-microfacet-brdf-spheres' });
  return {
    encode(frame, output, time) {
      view.set({ spheres: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
