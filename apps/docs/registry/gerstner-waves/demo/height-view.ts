/**
 * The raw output of `gerstner-waves`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the height of the
 * default waves seen from straight above, mid grey at rest level, white on crests, black in troughs.
 *
 * Browser-safe: it imports only `vgpu` and the item. The particle sea of the demo stays in `./picture.ts`.
 */
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { DEFAULT_WAVES, gerstnerUniform } from '../gerstner';
import heightShader from './height-view.wgsl';

/** The time of the card, seconds (the demo's second capture). */
export const HEIGHT_VIEW_TIME = 1.5;

/** Metres covered by the shorter side of the output: the demo's 40 m grid. */
export const HEIGHT_VIEW_EXTENT = 40;

/** Height drawn as white, metres: the sum of the amplitudes Q / k (1.13 m), so nothing clips. */
export const HEIGHT_RANGE = DEFAULT_WAVES.reduce((sum, wave) => sum + (wave.steepness * wave.wavelength) / (2 * Math.PI), 0);

export interface HeightView {
  /** Draws the height at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createHeightView(gpu: Gpu): Promise<HeightView> {
  const view = effect(gpu, heightShader, { label: 'gerstner-waves-height-view' });
  view.set({ waves: gerstnerUniform({ waves: DEFAULT_WAVES }) });
  return {
    encode(frame, output, time) {
      const [width, height] = output.size;
      const side = Math.min(width, height);
      view.set({
        settings: {
          span: [(HEIGHT_VIEW_EXTENT * width) / side, (HEIGHT_VIEW_EXTENT * height) / side],
          time,
          range: HEIGHT_RANGE,
          decode: output.format.endsWith('-srgb') ? 1 : 0,
          _pad0: 0,
          _pad1: 0,
          _pad2: 0,
        },
      });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
