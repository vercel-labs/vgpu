/**
 * The raw output of `fft-ocean`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): one field with the default
 * options, its height as grey over the whole output, mid grey at rest level, white on crests,
 * black in troughs.
 *
 * Browser-safe: it imports only `vgpu` and the item. The lit sea of the demo stays in `./picture.ts`.
 */
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { createFftOcean } from '../fft-ocean';
import heightShader from './height-view.wgsl';

/** The time of the card, seconds. */
export const HEIGHT_VIEW_TIME = 1.5;

/**
 * Unscaled height drawn as white (its negative as black). With the default options the height
 * has an rms of 0.08 to 0.10 and peaks of about 0.26 over the first 30 s (`reference.ts`), so only
 * the highest crests and deepest troughs clip.
 */
export const HEIGHT_RANGE = 0.25;

export interface HeightView {
  /** Encodes the field at `time` seconds and draws its height over the whole `output`. */
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createHeightView(gpu: Gpu): Promise<HeightView> {
  const ocean = await createFftOcean(gpu);
  try {
    const view = effect(gpu, heightShader, { label: 'fft-ocean-height-view' });
    return {
      encode(frame, output, time) {
        ocean.encode(frame, time);
        const [width, height] = output.size;
        const side = Math.min(width, height);
        view.set({
          settings: {
            tiles: [width / side, height / side],
            range: HEIGHT_RANGE,
            decode: output.format.endsWith('-srgb') ? 1 : 0,
          },
          field: ocean.texture,
          fieldSampler: ocean.sampler,
        });
        frame.pass(output, view);
      },
      dispose() {
        view.dispose();
        ocean.dispose();
      },
    };
  } catch (error) {
    ocean.dispose();
    throw error;
  }
}
