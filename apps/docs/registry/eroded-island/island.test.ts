import { expect, it } from 'vitest';
import { frame, init, target, type Frame, type Target } from 'vgpu/mock';
import { createIsland } from './island';

it('marches clouds before the landscape and composites to the resized output last', async () => {
  const gpu = await init();
  try {
    const output = target(gpu,{size:[128,72],format:'rgba8unorm'});
    const scene = await createIsland(gpu,output.size);
    frame(gpu,f => scene.encode(f,output,0));
    output.resize([72,128]);
    const list: Target[] = [];
    frame(gpu,f => {
      const pass = f.pass.bind(f);
      f.pass = ((input: Target | {target: Target}, body: Parameters<Frame['pass']>[1]) => {
        list.push('target' in input && !('color' in input) ? input.target : input as Target);
        pass(input as Target,body);
      }) as Frame['pass'];
      scene.encode(f,output,1/60);
    });
    expect(list.indexOf(scene.shade)).toBeGreaterThanOrEqual(0);
    expect(list.indexOf(scene.shade)).toBeLessThan(list.indexOf(scene.clouds));
    expect(list.indexOf(scene.clouds)).toBeLessThan(list.indexOf(scene.landscape));
    expect(list.at(-2)).toBe(scene.landscape);
    expect(list.at(-1)).toBe(output);
    expect(scene.landscape.size).toEqual([72,128]);
    scene.dispose();
  } finally { gpu.dispose(); }
});
