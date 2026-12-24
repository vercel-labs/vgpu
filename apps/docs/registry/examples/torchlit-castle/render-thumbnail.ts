import type { Gpu, Target } from 'vgpu';
import { CASTLE_VIEW } from './camera';
import { createStill } from './demo/still';

const view = { ...CASTLE_VIEW, distance: 79, target: [-1.5, 12.9, 0] } as const;

/** Two balls have gone through the castle: one broke the keep open and one a corner tower. */
export async function renderThumbnail(gpu: Gpu, output: Target): Promise<void> {
  const [width, height] = output.size;
  // A slow GPU has to get here too. So the balls fly unseen, the way there is drawn small and every
  // other step, and only the end gets all the pixels.
  const still = await createStill(gpu, output, { size: [width / 2, height / 2] });
  try {
    still.throwBall([22, 27, 45], [-20.5, -7.4, -38.9]);
    still.skip(42);
    still.throwBall([14, 17, 52], [-27, -1, -38]);
    still.skip(14);
    await still.run(36, { physics: 2, view });
    still.scene.resize([width, height]);
    await still.run(16, { physics: true, view });
  } finally {
    still.dispose();
  }
}
