/**
 * The card of `boids`: the first frame of its page (`demo/flock-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { FLOCK_VIEW_TIME, createFlockView } from './demo/flock-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createFlockView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? FLOCK_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
