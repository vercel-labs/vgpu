/**
 * The card of `owen-scrambled-sobol`: one frame of its page at t = 12.2 s (256 points) (`demo/dots-view.ts`). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { DOTS_VIEW_TIME, createDotsView } from './demo/dots-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createDotsView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? DOTS_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
