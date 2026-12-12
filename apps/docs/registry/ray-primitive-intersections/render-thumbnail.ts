/**
 * The card of `ray-primitive-intersections`: the first frame of its page (`demo/scene-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SCENE_VIEW_TIME, createSceneView } from './demo/scene-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSceneView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SCENE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
