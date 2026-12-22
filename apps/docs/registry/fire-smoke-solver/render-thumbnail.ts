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
    for (let i = 1; i <= (options.warmupFrames ?? 150); i++) {
      frame(gpu, (current) => view.encode(current, output, i / 60));
      if (i % 20 === 0) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
