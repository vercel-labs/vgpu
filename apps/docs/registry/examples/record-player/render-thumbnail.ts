import { frame, type Gpu, type Target } from 'vgpu';
import { createScene, exposure, playing } from './scene';
export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number }) {
  const view = await createScene(gpu, [output.size[0], output.size[1]]);
  try {
    view.pose(playing);
    const count = options.warmupFrames ?? 192;
    // A picture at rest needs no moving one first, so add samples to the exact average only.
    for (let i = 1; i < count; i++) {
      frame(gpu, (f) => view.tracer.encode(f));
      if (i % 8 === 7) await gpu.settled();
    }
    frame(gpu, (f) => view.encode(f, output, exposure));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
