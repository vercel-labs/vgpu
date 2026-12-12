import { expect, it } from 'vitest';
import { frame, init, target, type Target, type Frame } from 'vgpu/mock';
import { createAfterRain } from './after-rain';

it('draws clouds, coast, pane and depth, lens, bloom and finally the display', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [128,72], format: 'rgba8unorm' });
    const scene = await createAfterRain(gpu, output.size);
    frame(gpu, f => scene.encode(f,output,0));
    const passes: Target[] = [];
    frame(gpu, f => {
      const pass = f.pass.bind(f);
      f.pass = ((input: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
        passes.push('target' in input && !('color' in input) ? input.target : input as Target);
        pass(input as Target, body);
      }) as Frame['pass'];
      // A normal adjacent frame keeps the same world-space chart. The
      // initial chart bake is covered by the cloud layer's cache test.
      scene.encode(f, output, 1 / 60);
    });
    expect(passes.map(t => t === output ? 'screen' : scene.images.indexOf(t))).toEqual([
      -1,-1, 0,1,2, -1,-1,-1,3, -1,-1,-1,-1,-1,-1,-1,-1,-1,4, 'screen',
    ]);
    scene.dispose();
  } finally { gpu.dispose(); }
});
