import { frame, type Gpu, type Target } from 'vgpu';

import { THUMB_TIME, createCdlodView } from './demo/picture';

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
  const view = await createCdlodView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? THUMB_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
