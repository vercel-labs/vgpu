/**
 * What `multiscatter-energy-compensation` draws on its page and its card: the studio environment of
 * sh-irradiance's demo, prefiltered by split-sum-ibl, then two rows of silver spheres (`spheres.wgsl`),
 * single scattering above and compensated below, in linear values into a target the caller presents.
 * The 32 E_avg values are computed once on the CPU when the picture is created.
 */
import { effect, target, type Frame, type Gpu, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import studioShader from '../../sh-irradiance/demo/studio.wgsl';
import { createSplitSumIbl } from '../../split-sum-ibl/split-sum-ibl';
import { multiscatterAverageAlbedoTable } from '../multiscatter-energy-compensation';
import spheresShader from './spheres.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface MultiscatterPicture {
  /** Draws the spheres at `time` seconds (the environment turns) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createMultiscatterPicture(gpu: Gpu): Promise<MultiscatterPicture> {
  const table = multiscatterAverageAlbedoTable(32, 16, 256);
  const averageAlbedo = Array.from({ length: 8 }, (_, i) => [table[i * 4]!, table[i * 4 + 1]!, table[i * 4 + 2]!, table[i * 4 + 3]!]);
  const environment = target(gpu, { size: [256, 128], format: 'rgba16float', label: 'multiscatter-studio' });
  const studio = effect(gpu, studioShader, { label: 'multiscatter-studio' });
  const ibl = await createSplitSumIbl(gpu, { label: 'multiscatter-demo' });
  const view = effect(gpu, spheresShader, {
    label: 'multiscatter-spheres',
    set: { prefiltered: ibl.prefiltered, dfg: ibl.dfg, linearSampler: ibl.sampler, dfgSampler: ibl.dfgSampler },
  });
  return {
    encode(frame, output, time) {
      studio.set({ studio: { time, _pad0: 0, _pad1: 0, _pad2: 0 } });
      frame.pass(environment, studio);
      ibl.encode(frame, environment);
      view.set({ spheres: { size: [output.size[0], output.size[1]], levels: ibl.levels, _pad: 0, averageAlbedo } });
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
