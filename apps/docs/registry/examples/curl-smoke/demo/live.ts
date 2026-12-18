import { mountScene } from '../../../../lib/live-scene';
import { meta } from '../meta';
import { createCurlSmoke, defaults } from '../scene';

export function mount(canvas: HTMLCanvasElement) {
  const state = { ...defaults, paused: matchMedia('(prefers-reduced-motion: reduce)').matches };
  return mountScene(canvas, 'Curl smoke', state, async (gpu, output, panel) => {
    const scene = await createCurlSmoke(gpu, output.size);
    panel.add(state, 'turbulence', 0, 1.5, 0.01).name('Curl strength').onFinishChange(() => scene.reset());
    panel.add(state, 'paused').name('Pause');
    panel.add(scene, 'reset').name('Restart');
    return (f, dt) => {
      scene.resize(output.size);
      scene.encode(f, output, state.paused ? 0 : dt, state);
    };
  }, meta.thumb.requiredLimits);
}
