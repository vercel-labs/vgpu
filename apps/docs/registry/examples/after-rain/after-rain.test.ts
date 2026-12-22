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
    // Check the scene's own pass order. Internal lens passes can include
    // a tile reduction between the signed radius and the two half fields.
    const scenePasses = passes.filter(t => scene.images.includes(t) || t === output);
    expect(scenePasses).toHaveLength(6);
    [...scene.images, output].forEach((t, i) => expect(scenePasses[i]).toBe(t));
    const [coast, , depth, focused, glow] = scene.images;
    expect(passes.indexOf(coast!)).toBe(2);
    const lens = passes.slice(passes.indexOf(depth!) + 1, passes.indexOf(focused!));
    expect(lens.map(t => t.size)).toEqual(lens.length === 4
      ? [[128,72], [16,9], [64,36], [64,36]]
      : [[128,72], [64,36], [64,36]]);
    expect(passes.indexOf(glow!) - passes.indexOf(focused!)).toBe(10);
    expect(passes.at(-1)).toBe(output);
    scene.dispose();
  } finally { gpu.dispose(); }
});
