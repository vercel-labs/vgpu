/**
 * The card of `curl-noise`: one frame of its page at t = 2 s (`demo/flow-view.ts`). Pre-rendered and
 * committed (`pnpm --filter docs registry:thumbs`).
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { FLOW_VIEW_TIME, createFlowView } from './demo/flow-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createFlowView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? FLOW_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
