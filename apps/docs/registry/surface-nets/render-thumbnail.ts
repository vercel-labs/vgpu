import { frame, type Gpu, type Target } from 'vgpu';
import { createSurfaceNetsView } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const view = await createSurfaceNetsView(gpu);
  try {
    frame(gpu, (f) => view.encode(f, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
