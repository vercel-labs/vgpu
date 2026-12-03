/**
 * The card of `gerstner-waves`: one frame of its page, the height of the default waves seen from
 * above in grey at t = 1.5 s (`demo/height-view.ts`, the drawing the page uses). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`). The particle sea is still drawn by
 * `demo/picture.ts` for `demo/render.ts`.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { HEIGHT_VIEW_TIME, createHeightView } from './demo/height-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createHeightView(gpu);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? HEIGHT_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
