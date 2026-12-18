import { it, expect, vi } from 'vitest';
import { init, frame, target } from 'vgpu/mock';
import { createWindMeadow } from './wind-meadow';
it('fills the sky tables once then simulates before drawing and grading', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [128, 72], format: 'rgba8unorm' });
    const scene = await createWindMeadow(gpu, output, 256);
    function passes() {
      const order: string[] = [];
      frame(gpu, (f) => {
        const pass = f.pass.bind(f),
          compute = f.computePass.bind(f);
        vi.spyOn(f, 'pass').mockImplementation(((...args: Parameters<typeof pass>) => {
          order.push('render');
          pass(...args);
        }) as typeof pass);
        vi.spyOn(f, 'computePass').mockImplementation(((...args: Parameters<typeof compute>) => {
          order.push('compute');
          compute(...args);
        }) as typeof compute);
        scene.encode(f, 1, 0.02);
      });
      return order;
    }
    expect(passes()).toEqual(['render', 'compute', 'render', 'compute', 'render', 'render']);
    output.resize([72, 128]);
    expect(passes()).toEqual(['compute', 'render', 'render']);
    expect(scene.hdr.size).toEqual([72, 128]);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
