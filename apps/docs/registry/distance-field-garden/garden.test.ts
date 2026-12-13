import { expect, it, vi } from 'vitest';
import { frame, init, target } from 'vgpu/mock';
import { createGarden, gardenCamera } from './garden';

it('builds the sky tables once and draws into the supplied output', async () => {
  const gpu = await init();
  try {
    const garden = await createGarden(gpu);
    const output = target(gpu, { size: [80, 45] });
    frame(gpu, (f) => {
      const pass = vi.spyOn(f, 'pass');
      const scatter = vi.spyOn(f, 'computePass');
      garden.encode(f, output, gardenCamera);
      expect(pass).toHaveBeenCalledTimes(3);
      expect(scatter).toHaveBeenCalledTimes(1);
      expect(pass.mock.invocationCallOrder[0]).toBeLessThan(scatter.mock.invocationCallOrder[0]!);
      expect(pass.mock.invocationCallOrder[1]).toBeGreaterThan(scatter.mock.invocationCallOrder[0]!);
      expect(pass.mock.calls[2]![0]).toBe(output);
    });
    frame(gpu, (f) => {
      const pass = vi.spyOn(f, 'pass');
      const scatter = vi.spyOn(f, 'computePass');
      garden.encode(f, output, gardenCamera);
      expect(pass).toHaveBeenCalledTimes(1);
      expect(pass.mock.calls[0]![0]).toBe(output);
      expect(scatter).not.toHaveBeenCalled();
    });
    garden.dispose();
  } finally {
    gpu.dispose();
  }
});
