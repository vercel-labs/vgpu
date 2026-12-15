import { mountScene } from '../../lib/live-scene';
import { meta } from './meta';
import { createFishTank, defaults } from './scene';

export function mount(canvas: HTMLCanvasElement) {
  const state = { ...defaults, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  return mountScene(canvas, 'Fish tank', state, async (gpu, output, panel) => {
    const scene = await createFishTank(gpu, output);
    panel.add(state, 'paused').name('Pause');
    panel.add(scene, 'reset').name('Restart');
    return (f, dt) => {
      scene.encode(f, output, state.paused ? 0 : dt, state);
    };
  }, meta.thumb.requiredLimits);
}
