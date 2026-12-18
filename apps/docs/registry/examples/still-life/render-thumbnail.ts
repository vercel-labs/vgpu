import { frame, type Gpu, type Target } from 'vgpu';
import { createStillLife } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number } = {}) {
  const scene = createStillLife(gpu, output.size);
  try {
    for (let i = 0; i <= (options.warmupFrames ?? 255); i++) {
      frame(gpu, f => scene.encode(f, output));
    }
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
