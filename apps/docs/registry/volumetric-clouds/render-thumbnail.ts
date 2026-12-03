/**
 * The preview of `volumetric-clouds`: the demo's picture with the sun 20 degrees high and 40 degrees to
 * the right of the view, coverage 0.6, the camera 4 m above the sea pitched 8 degrees up, at time 0.
 * Pre-rendered and committed (`pnpm --filter docs registry:thumbs`); nothing runs the shader to show it.
 * The result does not depend on earlier frames, so `options` (time step, warm-up) are not used.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { PREVIEW, PREVIEW_TIME, createCloudsPicture } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, _options: ThumbnailOptions = {}): Promise<void> {
  const picture = await createCloudsPicture(gpu, output.size, PREVIEW);
  try {
    // The shader tone maps and applies gamma itself, so it draws straight into the plain rgba8unorm output.
    frame(gpu, (current) => picture.encode(current, output, PREVIEW_TIME));
    await gpu.settled();
  } finally {
    picture.dispose();
  }
}
