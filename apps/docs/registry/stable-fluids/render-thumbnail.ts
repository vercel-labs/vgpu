/**
 * The card of `stable-fluids`: the first frame of its page (`demo/fluid-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { FLUID_VIEW_TIME, createFluidView } from './demo/fluid-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createFluidView(gpu, output);
  try {
    for (let i=1;i<=72;i++) frame(gpu, current => view.encode(current, output, (options.time ?? FLUID_VIEW_TIME) + i/120));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
