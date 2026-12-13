import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { tmaParams, directionalSpreading, tmaSpectrum, createTmaWaveSpectrum } from './tma-wave-spectrum';
import shader from './probe.wgsl';

it('matches six CPU spectra and drives the field with repeatable depth changes', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [25, 25], format: 'rgba32float' });
    const draw = effect(gpu, shader);
    const sea = await createTmaWaveSpectrum(gpu);
    const capture = async () => {
      frame(gpu, f => sea.encode(f, 1.25));
      return sea.ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
    };
    let residual = 0;
    const heights: number[] = [];
    for (const fetch of [20000, 300000]) for (const depth of [2, 10, 100]) {
      const params = tmaParams({ fetch, depth, windSpeed: 16, direction: 0.45, swell: 0.65 });
      draw.set({ params });
      draw.draw({ target: output });
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < 625; i++) {
        const x = i % 25;
        const y = Math.floor(i / 25);
        const density = tmaSpectrum([(x - 12) * 0.021, (y - 12) * 0.021], params);
        const d = directionalSpreading((x + 0.5) * 0.12, (y + 0.5) * 0.25 - 3, params);
        residual = Math.max(residual, Math.abs(pixels[i * 4]! - density) / (1 + density), Math.abs(pixels[i * 4 + 1]! - d));
      }
      sea.set(params);
      const a = await capture();
      expect(a.every(Number.isFinite)).toBe(true);
      expect(() => sea.set({ depth: -5, patchSize: 172 })).toThrow(/depth/);
      expect(sea.ocean.patchSize).toBe(256);
      const b = await capture();
      expect(b.every((v, i) => v === a[i])).toBe(true);
      heights.push(Math.sqrt(a.reduce((sum, v, i) => sum + (i % 4 === 1 ? v * v : 0), 0) / 65536));
    }
    process.stdout.write(JSON.stringify({ residual, heights }) + '\n');
    expect(residual).toBeLessThan(0.001);
    expect(heights[0]!).toBeLessThan(heights[2]!);
    expect(heights[2]!).toBeLessThan(heights[5]!);
    sea.dispose();
  } finally {
    gpu.dispose();
  }
});
