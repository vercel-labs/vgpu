import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createNightStreet, initial, modes } from './night-street';

it('renders finite repeatable images at both scales across mode switches', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu,{ size:[192,108],format:'rgba16float' });
    const scene = await createNightStreet(gpu,output.size);
    for (const half of [false,true]) {
      for (const mode of modes) {
        async function capture() {
          scene.reset();
          for (let i = 0; i < 3; i++) frame(gpu,f => scene.encode(f,output,0,{ ...initial, mode, half }));
          return Promise.all([...scene.images,output].map(t => t.color.readFloats({ mipLevel:0,region:'all' })));
        }
        const a = await capture();
        const b = await capture();
        a.forEach((values,i) => {
          expect(values.every(Number.isFinite)).toBe(true);
          expect(values.every((x,j) => x === b[i]![j])).toBe(true);
        });
        expect(a.at(-1)!.some((x,i) => i%4 === 0 && x > 0.55)).toBe(true);
      }
    }
    scene.dispose();
  } finally { gpu.dispose(); }
});
