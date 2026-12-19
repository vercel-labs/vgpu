import { frame, type Gpu, type Target } from 'vgpu';
import { createUndertow } from './undertow';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const scene = await createUndertow(gpu, output.size);
  try {
    frame(gpu, (f) => scene.encode(f, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
