import { effect, frame, type Gpu, type Target } from 'vgpu';
import { createMisPathTracer, type MisPathTracer } from './mis-path-tracer';
import { camera } from './demo/picture';
import { plates } from './demo/plates';
import comparison from './demo/compare.wgsl';

/** Matched centre crops; only the sampling strategy and camera sample count vary. */
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const width = Math.ceil(output.size[0] / 3);
  const scene = plates(gpu);
  const views: MisPathTracer[] = [];
  const display = effect(gpu, comparison);
  try {
    for (const mode of ['light', 'bsdf', 'both'] as const) {
      const view = await createMisPathTracer(gpu, {
        ...scene,
        ...camera,
        mode,
        bounces: 1,
        size: [width, output.size[1]],
      });
      views.push(view);
      for (let i = 0; i < (mode === 'both' ? 8 : 16); i++) frame(gpu, (f) => view.encode(f));
    }
    display.set({
      light: views[0]!.output,
      bsdf: views[1]!.output,
      both: views[2]!.output,
      comparison: { width, size: output.size },
    });
    frame(gpu, (f) => f.pass(output, display));
    await gpu.settled();
  } finally {
    display.dispose();
    for (const view of views) view.dispose();
    scene.dispose();
  }
}
