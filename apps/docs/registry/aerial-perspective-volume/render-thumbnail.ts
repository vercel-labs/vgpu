/**
 * The card of `aerial-perspective-volume`: one frame of its page, hills seen from 1.5 km up without
 * (left) and with (right) the volume's air, and the raw volume along the bottom
 * (`demo/terrain-view.ts`, the drawing the page uses). Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { TERRAIN_VIEW_TIME, createTerrainView } from './demo/terrain-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createTerrainView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? TERRAIN_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
