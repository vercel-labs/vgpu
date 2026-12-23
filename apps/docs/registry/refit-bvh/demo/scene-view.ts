/**
 * The view of `refit-bvh`, drawn the same way by its page (`../page.tsx`) and by its committed card
 * (`../render-thumbnail.ts`). Browser-safe: it imports only `vgpu`, the item and the shared present.
 */
import { effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createRefitBvh } from '../refit-bvh';
import { BLOCKS, moveBlocks } from './blocks';
import shader from './blocks.wgsl';

/** The time of the card, seconds: the page's first frame. */
export const SCENE_VIEW_TIME = 4;
/** Seconds between two arrangements. The boxes are refitted every frame. */
const REARRANGE = 0.25;

export async function createSceneView(gpu: Gpu, output: Target | Surface, samples = 2) {
  const linear = target(gpu, { size: [output.size[0], output.size[1]], format: 'rgba16float', label: 'refit-bvh-linear' });
  const poses = new Float32Array(12 * BLOCKS), boxes = new Float32Array(8 * BLOCKS);
  const blocks = storage(gpu, poses.byteLength, 'read'), bounds = storage(gpu, boxes.byteLength, 'read');
  const tree = await createRefitBvh(gpu, { count: BLOCKS, bounds }), present = createPresent(gpu);
  const picture = effect(gpu, shader, { label: 'refit-bvh-blocks', set: { nodes: tree.nodes, order: tree.order, blocks } });
  let arranged = -Infinity;
  return {
    orbit: { pitch: [-0.25, 0.9], zoom: [0.55, 1.6] } as PageOrbitOptions,
    encode(frame: Frame, current: Target | Surface, time: number, _deltaSeconds?: number, orbit: PageOrbitView = NO_ORBIT) {
      const [width, height] = current.size;
      if (linear.size[0] !== width || linear.size[1] !== height) linear.resize([width, height]);
      moveBlocks(time, poses, boxes);
      blocks.write(poses);
      bounds.write(boxes);
      if (Math.abs(time - arranged) >= REARRANGE) {
        tree.set({ boxes });
        arranged = time;
      }
      tree.encode(frame);
      picture.set({ camera: { size: [width, height], samples, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass(linear, picture);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      picture.dispose();
      tree.dispose();
      for (const buffer of [blocks, bounds] as { destroy?: () => void }[]) buffer.destroy?.();
      releaseTarget(linear);
    },
  };
}
