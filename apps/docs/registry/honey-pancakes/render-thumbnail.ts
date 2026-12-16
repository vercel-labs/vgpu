import { frame, type Gpu, type Target } from 'vgpu';
import { createBreakfast } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createBreakfast(gpu, output);
  try {
    // Simulate the pour from a clean stack; only mesh the final state.
    for (let i = 0; i < 250; i++) frame(gpu, (f) => scene.advance(f, 1 / 30));
    frame(gpu, (f) => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
