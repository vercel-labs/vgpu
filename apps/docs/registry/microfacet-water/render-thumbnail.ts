/**
 * The card of `microfacet-water`: one frame of its page, the demo's sea under the gradient sky with the
 * sun 10 degrees above the horizon and its glitter, at t = 0 (`demo/shading-view.ts`, the drawing the
 * page uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SHADING_VIEW_TIME, createShadingView } from './demo/shading-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createShadingView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SHADING_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
