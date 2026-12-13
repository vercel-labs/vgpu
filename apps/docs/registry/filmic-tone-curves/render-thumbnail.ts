/**
 * The card of `filmic-tone-curves`: one frame of its page, five bands of exposure ramps (no curve,
 * Reinhard, extended Reinhard, Hable, PBR Neutral) with each curve traced over its band, at t = 0
 * (`demo/curves-view.ts`, the drawing the page uses). Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { CURVES_VIEW_TIME, createCurvesView } from './demo/curves-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createCurvesView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? CURVES_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
