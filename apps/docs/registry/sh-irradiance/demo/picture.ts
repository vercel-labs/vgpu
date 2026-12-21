/**
 * What `sh-irradiance` draws on its page and its card: the studio environment (`studio.wgsl`) into a
 * 256 x 128 equirectangular target, its nine coefficients through `createShProjection`, then the row of
 * spheres (`spheres.wgsl`) in linear values into a target the caller presents. The environment turns
 * with time, so the projection runs every frame (one workgroup over 32768 texels).
 */
import { effect, sampler, target, type Frame, type Gpu, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createShProjection } from '../sh-irradiance';
import spheresShader from './spheres.wgsl';
import studioShader from './studio.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface ShPicture {
  /** Draws the environment and the spheres at `time` seconds over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createShPicture(gpu: Gpu): Promise<ShPicture> {
  const environment = target(gpu, { size: [256, 128], format: 'rgba16float', label: 'sh-irradiance-studio' });
  const studio = effect(gpu, studioShader, { label: 'sh-irradiance-studio' });
  const projection = await createShProjection(gpu, { label: 'sh-irradiance-demo' });
  const view = effect(gpu, spheresShader, {
    label: 'sh-irradiance-spheres',
    set: {
      environment,
      linearSampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge' }),
      sh: projection.coefficients,
    },
  });
  return {
    encode(frame, output, time) {
      studio.set({ studio: { time, _pad0: 0, _pad1: 0, _pad2: 0 } });
      frame.pass(environment, studio);
      projection.encode(frame, environment);
      view.set({ spheres: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      projection.dispose();
      studio.dispose();
      releaseTarget(environment);
    },
  };
}
