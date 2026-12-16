import { frame, type Gpu, type Target } from 'vgpu';
import { createSlimeCreature } from './scene';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createSlimeCreature(gpu, output);
  try {
    scene.slime.x = -0.8;
    for (let i = 0; i < 40; i++) scene.slime.advance(1 / 30);
    frame(gpu, (f) => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
