import { frame, type Gpu, type Target } from 'vgpu';

import { VOLUME_VIEW_TIME, createVolumeView } from './demo/volume-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createVolumeView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? VOLUME_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
