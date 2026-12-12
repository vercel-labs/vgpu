/**
 * What `oklab-color` draws on its page and its card (`palette.wgsl`): the sRGB gamut in Oklch above four
 * gradients mixed in linear sRGB and in Oklab, in linear sRGB, into a target the caller presents.
 */
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import paletteShader from './palette.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface PalettePicture {
  /** Draws the picture at `time` seconds (the hues drift) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createPalettePicture(gpu: Gpu): PalettePicture {
  const view = effect(gpu, paletteShader, { label: 'oklab-color-palette' });
  return {
    encode(frame, output, time) {
      view.set({ palette: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
