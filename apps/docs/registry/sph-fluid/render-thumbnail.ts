/**
 * The card of `sph-fluid`: at the collision of two jets (`demo/sph-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { SPH_VIEW_TIME, createSphView } from './demo/sph-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSphView(gpu, output);
  try {
    const steps = options.warmupFrames ?? 82;
    const dt = options.dt ?? 1 / 120;
    for (let i = 0; i < steps; i++) {
      frame(gpu, (current) => view.step(current, SPH_VIEW_TIME + i * dt));
      if (i % 60 === 59) await gpu.settled();
    }
    frame(gpu, (current) => view.encode(current, output, SPH_VIEW_TIME + steps * dt));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
