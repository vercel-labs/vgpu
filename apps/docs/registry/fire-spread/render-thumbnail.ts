import { frame, type Gpu, type Target } from 'vgpu';

import { createView } from './demo/view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createView(gpu, output);
  const steps = options.warmupFrames ?? 480;
  try {
    for (let i = 1; i <= steps; i++) {
      frame(gpu, (current) => {
        view.step(current);
        if (i === steps) view.encode(current, output, i / 60);
      });
      if (i % 20 === 0) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
