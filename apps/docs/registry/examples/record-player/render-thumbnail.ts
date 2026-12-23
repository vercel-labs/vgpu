import { frame, type Gpu, type Target } from 'vgpu';
import { createScene, exposure, playing } from './scene';
export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number }) {
  const view = await createScene(gpu, [output.size[0], output.size[1]]);
  try {
    view.pose(playing);
    const count = options.warmupFrames ?? 24;
    for (let i = 1; i <= count; i++) {
      frame(gpu, (f) => view.encode(f, output, exposure, i === count));
      if (i % 8 === 0) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
