/**
 * The card of `froxel-volumetric-fog`: one frame of its page, light shafts through standing stones in
 * ground fog with the sun 11 degrees high (`demo/sun-view.ts`, the drawing the page uses). Pre-rendered
 * and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SUN_VIEW_TIME, createSunView } from './demo/sun-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSunView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SUN_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
