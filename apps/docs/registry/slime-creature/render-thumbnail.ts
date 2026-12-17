import { frame, type Gpu, type Target } from 'vgpu';
import { createSlimeCreature, previewGoal } from './scene';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createSlimeCreature(gpu, output);
  try {
    // Catch the two streams on opposite sides of the tall peg.
    for (let i = 0; i <= 170; i++) {
      previewGoal(scene.slime, i / 30);
      scene.slime.advance(1 / 30);
    }
    frame(gpu, (f) => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
