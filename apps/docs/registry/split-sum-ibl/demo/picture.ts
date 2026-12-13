/**
 * What `split-sum-ibl` draws on its page and its card: the studio environment of sh-irradiance's demo
 * into a 256 x 128 equirectangular target, prefiltered by `createSplitSumIbl` and projected by
 * `createShProjection` (for the plastic's diffuse), then two rows of spheres (`spheres.wgsl`) in linear
 * values into a target the caller presents. The environment turns with time, so both run every frame.
 */
import { effect, target, type Frame, type Gpu, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import studioShader from '../../sh-irradiance/demo/studio.wgsl';
import { createShProjection } from '../../sh-irradiance/sh-irradiance';
import { createSplitSumIbl } from '../split-sum-ibl';
import spheresShader from './spheres.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface IblPicture {
  /** Draws the spheres at `time` seconds (the environment turns) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createIblPicture(gpu: Gpu): Promise<IblPicture> {
  const environment = target(gpu, { size: [256, 128], format: 'rgba16float', label: 'split-sum-ibl-studio' });
  const studio = effect(gpu, studioShader, { label: 'split-sum-ibl-studio' });
  const ibl = await createSplitSumIbl(gpu, { size: 256, levels: 6, samples: 128, label: 'split-sum-ibl-demo' });
  const projection = await createShProjection(gpu, { label: 'split-sum-ibl-demo-sh' });
  const view = effect(gpu, spheresShader, {
    label: 'split-sum-ibl-spheres',
    set: { prefiltered: ibl.prefiltered, dfg: ibl.dfg, linearSampler: ibl.sampler, dfgSampler: ibl.dfgSampler, sh: projection.coefficients },
  });
  return {
    encode(frame, output, time) {
      studio.set({ studio: { time, _pad0: 0, _pad1: 0, _pad2: 0 } });
      frame.pass(environment, studio);
      ibl.encode(frame, environment);
      projection.encode(frame, environment);
      view.set({ spheres: { size: [output.size[0], output.size[1]], levels: ibl.levels, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      projection.dispose();
      ibl.dispose();
      studio.dispose();
      releaseTarget(environment);
    },
  };
}
