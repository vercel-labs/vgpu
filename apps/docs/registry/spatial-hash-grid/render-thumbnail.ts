/**
 * The card of `spatial-hash-grid`: the first frame of its page (`demo/grid-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { GRID_VIEW_TIME, createGridView } from './demo/grid-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createGridView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? GRID_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
