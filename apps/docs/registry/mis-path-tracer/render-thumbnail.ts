import { frame, type Gpu, type Target } from 'vgpu';
import { createView } from './demo/picture';
export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number } = {}) {
  const view = await createView(gpu, output);
  try {
    for (let i = 0; i < (options.warmupFrames ?? 32); i++) frame(gpu, (f) => view.encode(f, output));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
