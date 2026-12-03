/**
 * The preview of `ocean-shading`: the sea of `demo/render.ts` under the gradient sky, with the sun 10
 * degrees above the horizon and its glitter. The demo's radiance is rendered into an HDR target and
 * then clamped to 0..1 and encoded as sRGB, like the demo's own PNG. Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`); nothing runs the shader to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createPresent } from '../thumbnail-support/present';
import { createShadingPicture, createShadingTarget } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, _options: ThumbnailOptions = {}): Promise<void> {
  const radiance = createShadingTarget(gpu, output.size);
  const picture = createShadingPicture(gpu, output.size[0] / output.size[1]);
  const present = createPresent(gpu);
  try {
    picture.draws(radiance, 0, true);
    frame(gpu, (current) => present.encode(current, output, radiance));
    await gpu.settled();
  } finally {
    present.dispose();
    picture.dispose();
  }
}
