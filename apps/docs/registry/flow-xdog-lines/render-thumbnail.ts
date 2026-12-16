import { frame, type Gpu, type Target } from 'vgpu';
import { createPicture } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const view = await createPicture(gpu, output);
  try {
    frame(gpu, current => view.encode(current, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
