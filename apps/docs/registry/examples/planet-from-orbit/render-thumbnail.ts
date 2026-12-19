import { frame, type Gpu, type Target } from 'vgpu';
import { createOrbit } from './orbit';
export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const scene = await createOrbit(gpu);
  try {
    frame(gpu, (f) => scene.encode(f, output, { time: options.time ?? 0 }));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
