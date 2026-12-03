/**
 * The card of `sky-atmosphere`: one frame of its page, the sky looking at the horizon with the sun 10
 * degrees high on its way down (`demo/sky-view.ts`, the drawing the page uses). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SKY_VIEW_TIME, createSkyView } from './demo/sky-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSkyView(gpu, output);
  try {
    // The shader tone maps and applies gamma itself, so it draws straight into the plain rgba8unorm output.
    frame(gpu, (current) => view.encode(current, output, options.time ?? SKY_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
