import { frame, type Gpu, type Target } from 'vgpu';
import { createMarchingCubesView } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const view = await createMarchingCubesView(gpu, output);
  try {
    frame(gpu, f => view.encode(f, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
