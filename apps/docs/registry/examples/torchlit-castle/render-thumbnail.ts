import type { Gpu, Target } from 'vgpu';
import { CASTLE_VIEW } from './camera';
import { createStill } from './demo/still';

const view = { ...CASTLE_VIEW, distance: 79, target: [-1.5, 12.9, 0] } as const;

/** Two balls have gone through the castle: one broke the keep open and one a corner tower. */
export async function renderThumbnail(gpu: Gpu, output: Target): Promise<void> {
  const [width, height] = output.size;
  // The way there is drawn small, so that a slow GPU can get there too. Only the end needs the pixels.
  const still = await createStill(gpu, output, { size: [width / 2, height / 2] });
  try {
    await still.run(12, { view });
    still.throwBall([22, 27, 45], [-20.5, -7.4, -38.9]);
    await still.run(42, { physics: true, view });
    still.throwBall([14, 17, 52], [-27, -1, -38]);
    await still.run(78, { physics: true, view });
    still.scene.resize([width, height]);
    await still.run(24, { physics: true, view });
  } finally {
    still.dispose();
  }
}
