import { frame, type Gpu, type Target } from 'vgpu';

import { createView } from './demo/view';

export async function renderThumbnail(gpu: Gpu, output: Target): Promise<void> {
  const view = await createView(gpu);
  try {
    for (let i = 0; !view.loop.ready; i++) {
      frame(gpu, (current) => view.bake(current));
      if (i % 20 === 0) await gpu.settled();
    }
    frame(gpu, (current) => view.encode(current, output, 0, 1.3));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
