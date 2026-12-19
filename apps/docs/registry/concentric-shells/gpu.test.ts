import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { pcgHash3dCpu, pcgHashToUnitCpu } from '../pcg-hash/pcg-hash';
import { createConcentricShells } from './concentric-shells';
import probe from './probe.wgsl';

// Rasterize the 32 root disks touching scanline 11, shrinking each to its tip.
function reference() {
  const alpha = new Float32Array(128 * 32);
  for (let root = 0; root < 32; root++) {
    const [u, v, w] = pcgHash3dCpu([root, 2, 0]).map(pcgHashToUnitCpu) as [number, number, number];
    const height = 16 + 17 * w;
    for (let layer = 1; layer <= height; layer++) {
      const radius = 1.5 * (1 - layer / height);
      for (let x = 0; x < 4; x++) {
        const distance = Math.hypot(x - 0.5 - 2 * u, 2.5 - 2 * v);
        alpha[(layer - 1) * 128 + root * 4 + x] = Math.min(1, Math.max(0, radius + 0.5 - distance));
      }
    }
  }
  return alpha;
}

it('places shells in model units and samples the tiled bake from root to tip', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    for (const layers of [0, 1.5, 65]) await expect(createConcentricShells(gpu, { layers })).rejects.toThrow(/layers/);
    const coat = await createConcentricShells(gpu);
    expect(coat.layers).toBe(32);
    const out = target(gpu, { size: [256, 32], format: 'rgba32float' });
    const read = effect(gpu, probe, { set: { strands: coat.volume, linearSampler: coat.sampler } });
    frame(gpu, (f) => {
      coat.encode(f);
      f.pass(out, read);
    });
    const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    const alpha = reference();
    let error = 0;
    for (let i = 0; i < alpha.length; i++) {
      const row = Math.floor(i / 128);
      const start = 4 * (row * 256 + (i % 128));
      const h = (row + 1) / 32;
      for (const index of [start, start + 512]) {
        const expected = [1 - 2 * h, 2 + 4 * h, 3 + h, alpha[i]!];
        expected.forEach((value, c) => {
          error = Math.max(error, Math.abs(value - pixels[index + c]!));
        });
      }
    }
    expect(error).toBeLessThan(0.0021);
    coat.set({ layers: 4 });
    expect(() => coat.set({ layers: NaN })).toThrow(/layers/);
    expect(coat.layers).toBe(4);
    coat.dispose();
    coat.dispose();
    expect(() => coat.set({ layers: 1 })).toThrow(/dispose/);
  } finally {
    gpu.dispose();
  }
});
