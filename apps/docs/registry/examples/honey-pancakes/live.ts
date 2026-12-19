import { mountScene } from '../../../lib/live-scene';
import { meta } from './meta';
import { createBreakfast, defaults } from './scene';

export function mount(canvas: HTMLCanvasElement) {
  const state = { ...defaults, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  return mountScene(
    canvas,
    meta.title,
    state,
    async (gpu, output, panel) => {
      const scene = await createBreakfast(gpu, output);
      panel.add(state, 'rate', 0, 1.5, 0.05).name('Pour speed');
      panel.add(state, 'paused').name('Pause');
      panel.add(scene, 'reset').name('Clean stack');
      return (f, dt) => scene.encode(f, output, state.paused ? 0 : dt, state);
    },
    meta.thumb.requiredLimits
  );
}
