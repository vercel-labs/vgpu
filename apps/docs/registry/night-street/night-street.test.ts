import { expect, it } from 'vitest';
import { frame, init, target, type Target, type Frame } from 'vgpu/mock';
import { streetGeometry } from './geometry';
import { createNightStreet, initial } from './night-street';

it('loads a finite, nonempty indexed mesh with no out-of-range faces', () => {
  const { vertices, indices } = streetGeometry();
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.length).toBeGreaterThan(3000);
  expect(indices.every(i => i < vertices.length/4)).toBe(true);
});

it('draws the reflection, street, depth, lens, bloom, grade and selected output', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size:[128,72], format:'rgba8unorm' });
    const scene = await createNightStreet(gpu,output.size);
    for (const [mode,count] of [['None',1],['Luma',1],['Morphological',3],['Temporal',3]] as const) {
      const passes: Target[] = [];
      frame(gpu, f => {
        const pass = f.pass.bind(f);
        f.pass = ((input: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
          passes.push('target' in input && !('color' in input) ? input.target : input as Target);
          pass(input as Target,body);
        }) as Frame['pass'];
        scene.encode(f,output,0,{ ...initial, mode });
      });
      if (mode === 'None') {
        expect(passes.indexOf(scene.lamps[0]!)).toBeLessThan(passes.indexOf(scene.images[0]!));
        expect(passes).toContain(scene.lamps[1]);
      } else expect(passes).not.toContain(scene.lamps[0]);
      const images = passes.filter(t => scene.images.includes(t));
      scene.images.forEach((t,i) => expect(images[i]).toBe(t));
      expect(passes.at(-1)).toBe(output);
      expect(passes.length - 1 - passes.indexOf(scene.images.at(-1)!)).toBe(count);
    }
    const order: Target[] = [];
    frame(gpu,f => {
      const pass = f.pass.bind(f);
      f.pass = ((input: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
        order.push('target' in input && !('color' in input) ? input.target : input as Target);
        pass(input as Target,body);
      }) as Frame['pass'];
      scene.encode(f,output,0,{ ...initial,half:true,mode:'Morphological' });
    });
    expect(order.slice(-5).map(t => t.size)).toEqual([[64,36],[64,36],[64,36],[128,72],[128,72]]);
    expect(order.at(-1)).toBe(output);
    scene.dispose();
  } finally { gpu.dispose(); }
});
