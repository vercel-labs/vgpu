import { expect, it, vi } from 'vitest';
import { frame, init, target } from 'vgpu/mock';
import { createStillLife, defaults } from './scene';

it('alternates histories, stops at the budget and resets on a new view or sequence', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [96, 64] });
    const scene = createStillLife(gpu, output.size);
    const settings = { ...defaults, samples: 2 };
    const render = () => frame(gpu, f => {
      const draw = vi.spyOn(f, 'pass');
      scene.encode(f, output, settings);
      expect(draw.mock.calls.map(([to]) => to)).toEqual([scene.hdr, output]);
    });
    render();
    const first = scene.hdr;
    render();
    expect(scene.hdr).not.toBe(first);
    expect(scene.samples).toBe(2);
    frame(gpu, f => {
      const draw = vi.spyOn(f, 'pass');
      scene.encode(f, output, settings);
      expect(draw).toHaveBeenCalledTimes(1);
      expect(draw.mock.calls[0]![0]).toBe(output);
    });
    settings.yaw += 0.2;
    render();
    expect(scene.samples).toBe(1);
    render();
    settings.sequence = 'PCG';
    render();
    expect(scene.samples).toBe(1);
    render();
    expect(scene.samples).toBe(2);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
