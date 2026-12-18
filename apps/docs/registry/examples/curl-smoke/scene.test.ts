import { expect, it, vi } from 'vitest';
import { frame, init, target } from 'vgpu/mock';
import { createCurlSmoke } from './scene';

it('advects, scans and scatters before drawing and resolving light', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [96, 64] });
    const scene = await createCurlSmoke(gpu, output.size);
    frame(gpu, f => {
      const compute = vi.spyOn(f, 'computePass');
      const draw = vi.spyOn(f, 'pass');
      scene.encode(f, output, 1 / 60);
      expect(compute.mock.calls.map(([descriptor]) => descriptor.label)).toEqual(['advect', 'blelloch-scan', 'compact']);
      expect(compute.mock.invocationCallOrder[2]).toBeLessThan(draw.mock.invocationCallOrder[0]!);
      expect(draw.mock.calls.map(([to]) => to)).toEqual([scene.hdr, output]);
    });
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
