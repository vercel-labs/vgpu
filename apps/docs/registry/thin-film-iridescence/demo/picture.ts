/**
 * What `thin-film-iridescence` draws on its page and its card: the studio environment of sh-irradiance's
 * demo, prefiltered by split-sum-ibl, then a row of oxide-coated metal and a row of soap bubbles
 * (`spheres.wgsl`), in linear values, into a target the caller presents.
 */
import { effect, target, type Frame, type Gpu, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import studioShader from '../../sh-irradiance/demo/studio.wgsl';
import { createSplitSumIbl } from '../../split-sum-ibl/split-sum-ibl';
import spheresShader from './spheres.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface FilmPicture {
  /** Draws the spheres at `time` seconds (the environment turns, the bubbles swirl) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createFilmPicture(gpu: Gpu): Promise<FilmPicture> {
  const environment = target(gpu, { size: [256, 128], format: 'rgba16float', label: 'thin-film-studio' });
  const studio = effect(gpu, studioShader, { label: 'thin-film-studio' });
  const ibl = await createSplitSumIbl(gpu, { levels: 4, samples: 64, dfgSize: 4, dfgSamples: 4, label: 'thin-film-demo' });
  const view = effect(gpu, spheresShader, { label: 'thin-film-spheres', set: { prefiltered: ibl.prefiltered, linearSampler: ibl.sampler } });
  return {
    encode(frame, output, time) {
      studio.set({ studio: { time, _pad0: 0, _pad1: 0, _pad2: 0 } });
      frame.pass(environment, studio);
      ibl.encode(frame, environment);
      view.set({ spheres: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      ibl.dispose();
      studio.dispose();
      releaseTarget(environment);
    },
  };
}
