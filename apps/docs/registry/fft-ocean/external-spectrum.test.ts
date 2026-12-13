import { expect, it } from 'vitest';
import { frame, init, storage } from 'vgpu/node';
import { createFftOcean, fftOceanSlopeVariance } from './fft-ocean';

// One conjugate pair at a time on a 2π metre patch. The two inverse transforms divide by 256².
function height(x: number, time: number, depth: number, k: number) {
  return Math.cos(2 * Math.PI * k * x / 256 + time * Math.sqrt(9.81 * k * Math.tanh(k * depth)));
}

it('borrows a spectrum and evolves a unit cosine at finite and infinite depth', async (ctx) => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const cells = new Float32Array(256 * 256 * 4);
    const initialSpectrum = storage(gpu, cells.byteLength, 'read');
    const depth = Math.log(3) / 2;
    const ocean = await createFftOcean(gpu, { initialSpectrum, patchSize: 2 * Math.PI, depth });
    expect(() => fftOceanSlopeVariance(ocean)).toThrow(/initialSpectrum/);
    for (const bad of [0, -1, NaN, 1e100, 1e-100]) {
      expect(() => ocean.set({ patchSize: 200, depth: bad })).toThrow(/depth/);
      expect(ocean.patchSize).toBe(2 * Math.PI);
    }
    for (const k of [1, 3, 7]) {
      cells.fill(0);
      cells[(128 * 256 + 128 + k) * 4] = 32768;
      cells[(128 * 256 + 128 - k) * 4 + 2] = 32768;
      initialSpectrum.write(cells);
      for (const d of [depth, 0.5, Infinity, 0.1, 100, 5000]) {
        if (k !== 1 || d !== depth) ocean.set({ depth: d, seed: 42 });
        frame(gpu, current => ocean.encode(current, 0.7));
        const data = await ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });
        for (let x = 0; x < 256; x++) {
          expect(Math.abs(data[4 * x + 1]! - height(x, 0.7, d, k)), `k=${k}, depth=${d}`).toBeLessThan(0.001);
        }
      }
    }
    ocean.dispose();
    initialSpectrum.write(cells);
    await expect(createFftOcean(gpu, { initialSpectrum: storage(gpu, 16) })).rejects.toThrow(/initialSpectrum/);
    await expect(createFftOcean(gpu, { depth: 0 })).rejects.toThrow(/depth/);
  } finally {
    gpu.dispose();
  }
});
