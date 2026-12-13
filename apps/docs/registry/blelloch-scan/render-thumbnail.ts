/**
 * The card of `blelloch-scan`: the first frame of its page (`demo/compaction-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { COMPACTION_VIEW_TIME, createCompactionView } from './demo/compaction-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createCompactionView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? COMPACTION_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
