/**
 * The card of `raymarched-cloud-layer`: one frame of its page, the cloud layer over its sky looking up from
 * the horizon (pitch 18 degrees), sun 20 degrees high and 40 degrees to the right, coverage 0.6, at the
 * page's first frame
 * (`demo/clouds-view.ts`, the drawing the page uses). Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`). The result does not depend on earlier frames, so the time
 * step and warm-up options are not used.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createCloudsView } from './demo/clouds-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createCloudsView(gpu, output);
  try {
    // The shader tone maps and applies gamma itself, so it draws straight into the plain rgba8unorm output.
    frame(gpu, (current) => view.encode(current, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
