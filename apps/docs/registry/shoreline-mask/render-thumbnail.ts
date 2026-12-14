import { frame, type Gpu, type Target } from 'vgpu';

import { SHORE_VIEW_TIME, createShoreView } from './demo/shore-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createShoreView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SHORE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
