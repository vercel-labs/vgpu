import { frame, type Gpu, type Target } from 'vgpu';
import { createGrassView } from './demo/view';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const view = await createGrassView(gpu, output);
  try {
    for (let i = 0; i < 12; i++) frame(gpu, (f) => view.encode(f, output, i / 30, 1 / 30));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
