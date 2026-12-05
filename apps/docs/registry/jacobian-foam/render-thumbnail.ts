/**
 * The card of `jacobian-foam`: one frame of its page, the foam map in grey after the demo's history of 5
 * simulated seconds (`meta.thumb.warmupFrames` frames at 60 per second; `demo/foam-view.ts`, the drawing
 * the page uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`). The lit sea with
 * the foam on it is still drawn by `demo/picture.ts` for `demo/render.ts`.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createFoamView } from './demo/foam-view';
import { FRAMES } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createFoamView(gpu, { frames: options.warmupFrames ?? FRAMES });
  try {
    // The page's first frame: the map at the end of the history, not stepped.
    frame(gpu, (current) => view.encode(current, output, 0, 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
