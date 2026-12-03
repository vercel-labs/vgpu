/**
 * The preview of `ocean-foam`: the sea of `demo/surface.wgsl` seen from above at an angle, with the
 * foam of the item on it, after 5 simulated seconds (the demo's simulation: `meta.thumb.warmupFrames`
 * frames at 60 per second). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`);
 * nothing runs the shader to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createSeaTarget } from '../fft-ocean/demo/picture';
import { createPresent } from '../thumbnail-support/present';
import { FRAMES, createFoamSurface, simulateFoam } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const simulation = await simulateFoam(gpu, { frames: options.warmupFrames ?? FRAMES });
  const picture = createSeaTarget(gpu, output.size, 'ocean-foam-thumbnail');
  const surface = createFoamSurface(gpu, simulation, output.size[0] / output.size[1]);
  const present = createPresent(gpu);
  try {
    frame(gpu, (current) => {
      current.pass(picture, surface);
      present.encode(current, output, picture);
    });
    await gpu.settled();
  } finally {
    present.dispose();
    surface.dispose();
    simulation.foam.dispose();
    simulation.ocean.dispose();
  }
}
