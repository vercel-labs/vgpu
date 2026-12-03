/**
 * The preview of `fft-ocean`: the lit sea of the three wave cascades, the camera 3 m above the mean
 * water level looking at the horizon (the right half of the demo's `ocean-cascades-3m.png`, at
 * t = 1.5 s). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`); nothing runs the
 * shader to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createPresent } from '../thumbnail-support/present';
import {
  CASCADES_TIME,
  CASCADES_VIEWS,
  HEIGHT_SCALE,
  createCascadesDraw,
  createFftOceanCascades,
  createSeaTarget,
  fftOceanCascadesUniform,
} from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const sea = await createFftOceanCascades(gpu);
  const picture = createSeaTarget(gpu, output.size, 'fft-ocean-thumbnail');
  const present = createPresent(gpu);
  const cascades = createCascadesDraw(gpu, CASCADES_VIEWS[0]!, output.size[0] / output.size[1], 'fft-ocean-thumbnail-cascades', {
    sea: fftOceanCascadesUniform(sea, { height: HEIGHT_SCALE }),
    fields: [sea.cascades[0].texture, sea.cascades[1].texture, sea.cascades[2].texture],
    sampler: sea.sampler,
    shadeWeights: [1, 1, 1],
    fade: 1,
  });
  try {
    frame(gpu, (current) => {
      sea.encode(current, options.time ?? CASCADES_TIME);
      current.pass(picture, cascades);
      present.encode(current, output, picture);
    });
    await gpu.settled();
  } finally {
    cascades.dispose();
    present.dispose();
    sea.dispose();
  }
}
