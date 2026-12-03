/**
 * The preview of `gerstner-waves`: the particle sea of `demo/render.ts` at t = 1.5 s. The picture is
 * pre-rendered and committed (`pnpm --filter docs registry:thumbs`); nothing runs the shader to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createPresent } from '../thumbnail-support/present';
import { createParticleSea, createParticleTarget } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

/** The time of the demo's second capture. */
const TIME = 1.5;

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const picture = createParticleTarget(gpu, output.size);
  const sea = createParticleSea(gpu, output.size[0] / output.size[1]);
  const present = createPresent(gpu);
  try {
    sea.render(picture, options.time ?? TIME);
    frame(gpu, (current) => present.encode(current, output, picture));
    await gpu.settled();
  } finally {
    present.dispose();
    sea.dispose();
  }
}
