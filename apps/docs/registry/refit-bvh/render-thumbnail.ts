/** The card of `refit-bvh`: the first frame of its page, `demo/scene-view.ts`, with finer edges. */
import { frame, type Gpu, type Target } from 'vgpu';
import { SCENE_VIEW_TIME, createSceneView } from './demo/scene-view';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { readonly time?: number } = {}): Promise<void> {
  const view = await createSceneView(gpu, output, 3);
  try {
    frame(gpu, (current) => view.encode(current, output, options.time ?? SCENE_VIEW_TIME));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
