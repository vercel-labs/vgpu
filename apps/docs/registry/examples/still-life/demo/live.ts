import { mountScene } from '../../../../lib/live-scene';
import { createStillLife, defaults } from '../scene';

export function mount(canvas: HTMLCanvasElement) {
  const state = { ...defaults };
  return mountScene(canvas, 'Path-traced still life', state, async (gpu, output, panel) => {
    const scene = createStillLife(gpu, output.size);
    panel.add(state, 'sequence', ['Sobol', 'PCG']).name('Sampler');
    panel.add(state, 'samples', [4, 8, 16, 32, 64, 128, 256]).name('Sample limit');
    panel.add(scene, 'samples').name('Samples').listen().disable();
    panel.add(scene, 'reset').name('Restart');
    return f => {
      scene.resize(output.size);
      scene.encode(f, output, state);
    };
  });
}
