import { frame, type Gpu, type Target } from 'vgpu';
import { createRockyCoast } from './rocky-coast';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const coast = await createRockyCoast(gpu, output.size);
  try {
    frame(gpu, current => coast.encode(current, output, options.time ?? 0, 0));
    await gpu.settled();
  } finally {
    coast.dispose();
  }
}
