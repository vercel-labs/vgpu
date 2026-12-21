/**
 * The card of `pyramid-bloom`: one frame of its page at t = 1.5 s, a few bright points and shapes on
 * black, split down the middle: left without bloom, right with it at intensity 0.15
 * (`demo/split-view.ts`, the drawing the page uses). Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`). The particle ocean is still drawn by `demo/picture.ts` for
 * `demo/render.ts`.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SPLIT_VIEW_TIME, createSplitView } from './demo/split-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSplitView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SPLIT_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
