/**
 * The card of `hosek-wilkie-sky`: one frame of its page, its sky (left) beside sky-view-lut's (right)
 * with the sun 10 degrees high (`demo/compare-view.ts`, the drawing the page uses). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { COMPARE_VIEW_TIME, createCompareView } from './demo/compare-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createCompareView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? COMPARE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
