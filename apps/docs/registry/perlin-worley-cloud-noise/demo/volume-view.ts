import { createCloudNoise } from '../cloud';
import { sampler, effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import volumeShader from './volume.wgsl';

/** The time of the card, seconds. */
export const VOLUME_VIEW_TIME = 3;

export interface VolumeView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createVolumeView(gpu: Gpu, output: Target | Surface): Promise<VolumeView> {
  const noise = await createCloudNoise(gpu);
  let baked = false;
  const repeat = sampler(gpu, { minFilter: "linear", magFilter: "linear", addressModeU: "repeat", addressModeV: "repeat", addressModeW: "repeat" });
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const volume = effect(gpu, volumeShader, { set: { base: noise.base, detail: noise.detail, repeat } });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      if (!baked) { noise.encode(frame); baked = true; }
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      volume.set({ view: { size: [size[0], size[1]], time } });
      frame.pass(picture, volume);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      noise.dispose();
      volume.dispose();
      releaseTarget(picture);
    },
  };
}
