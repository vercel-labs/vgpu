/**
 * The card of `multiscatter-energy-compensation`: the first frame of its page (`demo/spheres-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SPHERES_VIEW_TIME, createSpheresView } from './demo/spheres-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSpheresView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SPHERES_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
