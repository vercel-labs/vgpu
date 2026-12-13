/**
 * The card of `boids`: after gathering from a uniform random seed (`demo/flock-view.ts`, the drawing the page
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
    const steps = options.warmupFrames ?? 340;
    const dt = options.dt ?? 1/60;
    for (let i=0;i<steps;i++) {
      frame(gpu, current => view.step(current, FLOCK_VIEW_TIME+i*dt));
      if (i%60===59) await gpu.settled();
    }
    frame(gpu, current => view.encode(current, output, FLOCK_VIEW_TIME+steps*dt));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
