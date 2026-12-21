import { frame, type Gpu, type Target } from 'vgpu';
import { createView } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const view = await createView(gpu, output);
  try {
    frame(gpu, f => view.encode(f, output));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
