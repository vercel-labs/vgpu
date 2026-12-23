import { frame, type Gpu, type Target } from 'vgpu';
import { createView } from './demo/view';

export async function renderThumbnail(gpu: Gpu, output: Target): Promise<void> {
  // Fewer vertices and walks than the page: the card is drawn without a graphics card.
  const view = await createView(gpu, output, { step: 0.06, walks: 1024 });
  try {
    while (view.baked.progress < 1) {
      frame(gpu, (f) => view.baked.encodeBake(f, 2));
      await gpu.settled();
    }
    frame(gpu, (f) => view.encode(f, output, 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
