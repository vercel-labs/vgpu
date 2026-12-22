/**
 * The card of `oklab-color`: the first frame of its page (`demo/palette-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { PALETTE_VIEW_TIME, createPaletteView } from './demo/palette-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createPaletteView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? PALETTE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
