import { frame, type Gpu, type Target } from 'vgpu';

import { CELLS_VIEW_TIME, createCellsView } from './demo/cells-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const view = await createCellsView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? CELLS_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
