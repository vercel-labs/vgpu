import { frame, type Gpu, type Target } from 'vgpu';
import { createLeafView } from './demo/view';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const view = await createLeafView(gpu, output);
  try {
    frame(gpu, (f) => view.encode(f, output));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
