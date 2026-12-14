import { frame, type Gpu, type Target } from 'vgpu';

import { SLOPE_VIEW_TIME, createSlopeView } from './demo/slope-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createSlopeView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SLOPE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
