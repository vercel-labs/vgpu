import { it, expect } from 'vitest';
import { init, frame, target } from 'vgpu/node';
import { meta } from './meta';
import { createWindMeadow } from './wind-meadow';
it('renders finite HDR and identical pixels from the same seed and steps', async (ctx) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_VALIDATE === 'require') throw error;
    return undefined;
  });
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const output = target(gpu, { size: [192, 108], format: 'rgba8unorm' });
    const scene = await createWindMeadow(gpu, output, 12000);
    async function capture() {
      scene.field.reset();
      for (let i = 1; i <= 4; i++) frame(gpu!, (f) => scene.encode(f, i / 30, 1 / 30));
      await gpu!.settled();
      const hdr = await scene.hdr.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(hdr.every(Number.isFinite)).toBe(true);
      expect(new Float32Array(await scene.field.blades.read()).every(Number.isFinite)).toBe(true);
      const pixels = new Uint8Array(await output.color.read({ mipLevel: 0, region: 'all' }));
      expect(new Set(pixels).size).toBeGreaterThan(90);
      return pixels;
    }
    const a = await capture(),
      b = await capture();
    expect(a.every((v, i) => v === b[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
