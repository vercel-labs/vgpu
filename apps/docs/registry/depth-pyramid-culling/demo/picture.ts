import { effect, storage, target, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createDepthPyramid } from '../depth-pyramid-culling';
import screen from './screen.wgsl';
import wall from './wall.wgsl';

export async function createPicture(gpu: Gpu, _output: Surface | Target) {
  const size = [512, 288] as const;
  const maxCount = 24 * 27;
  const pass = await createDepthPyramid(gpu, { size, maxCount });
  const boxes = storage(gpu, maxCount * 32, 'read-write');
  const data = new Float32Array(maxCount * 8);
  for (let i = 0; i < maxCount; i++) {
    const x = 20 * (i % 24) + 16,
      y = 10 * Math.floor(i / 24) + 8;
    data.set([x, y, x + 7, y + 7, 0.75], i * 8);
  }
  boxes.write(data);
  const depth = target(gpu, { size, format: 'r32float' });
  const cast = effect(gpu, wall);
  const view = effect(gpu, screen, { set: { flags: pass.flags } });
  return {
    encode(f: Frame, output: Surface | Target, time: number) {
      cast.set({ phase: time });
      view.set({ resolution: output.size });
      f.pass(depth, cast);
      pass.encode(f, depth, boxes);
      f.pass(output, view);
    },
    dispose() {
      view.dispose();
      cast.dispose();
      releaseTarget(depth);
      pass.dispose();
      (boxes as typeof boxes & { destroy?: () => void }).destroy?.();
    },
  };
}
