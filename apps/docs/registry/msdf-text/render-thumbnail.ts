import { frame, type Gpu, type Target } from 'vgpu';

import { STUDY_VIEW_TIME, createStudyView } from './demo/study-view';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  options: ThumbnailOptions = {},
): Promise<void> {
  const view = await createStudyView(gpu, output);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? STUDY_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
