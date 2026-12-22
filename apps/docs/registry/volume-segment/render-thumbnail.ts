import { frame, type Gpu, type Target } from 'vgpu';

import { createView } from './demo/view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createView(gpu);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? 2.4));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
