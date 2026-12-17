/**
 * The card of `implicit-viscosity`: at impact (`demo/viscosity-view.ts`, the drawing the page
 * uses). Pre-rendered and committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createViscosityView } from './demo/viscosity-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  options: ThumbnailOptions = {}
): Promise<void> {
  const view = await createViscosityView(gpu, output);
  try {
    const steps = options.warmupFrames ?? 89;
    const dt = options.dt ?? 1 / 120;
    for (let i = 0; i < steps; i++) {
      frame(gpu, (current) => view.step(current, i * dt));
      if (i % 60 === 59) await gpu.settled();
    }
    frame(gpu, (current) => view.encode(current, output, steps * dt));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
