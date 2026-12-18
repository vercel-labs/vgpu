import { frame, type Gpu, type Target } from 'vgpu';
import { createNightStreet } from './night-street';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const scene = await createNightStreet(gpu, output.size);
  try {
    for (let i = 0; i < 12; i++) frame(gpu, f => scene.encode(f,output,options.time ?? 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
