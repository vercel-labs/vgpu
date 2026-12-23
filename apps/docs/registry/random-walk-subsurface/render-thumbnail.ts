import { frame, type Gpu, type Target } from 'vgpu';
import { createView } from './demo/view';

export async function renderThumbnail(gpu: Gpu, output: Target, { warmupFrames: paths = 96 } = {}): Promise<void> {
  const view = await createView(gpu);
  try {
    for (let i = 0; i < paths; i++) {
      frame(gpu, (f) => view.encode(f, output));
      if (i % 8 === 7) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
