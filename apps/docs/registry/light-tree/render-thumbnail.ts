import { frame, type Gpu, type Target } from 'vgpu';
import { createSceneView } from './demo/scene-view';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}): Promise<void> {
  const view = await createSceneView(gpu);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
