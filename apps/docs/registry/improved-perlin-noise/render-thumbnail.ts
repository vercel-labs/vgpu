/**
 * The card of `improved-perlin-noise`: one frame of its page at t = 2 s (`demo/panels-view.ts`). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { PANELS_VIEW_TIME, createPanelsView } from './demo/panels-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createPanelsView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? PANELS_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
