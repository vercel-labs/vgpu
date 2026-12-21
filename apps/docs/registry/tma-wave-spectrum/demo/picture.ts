import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createTmaWaveSpectrum } from '../tma-wave-spectrum';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const fields: Awaited<ReturnType<typeof createTmaWaveSpectrum>>[] = [];
  try {
    for (const fetch of [20000, 300000]) for (const depth of [2, 10, 100]) {
      fields.push(await createTmaWaveSpectrum(gpu, { fetch, depth, patchSize: fetch === 300000 ? 512 : 256, windSpeed: 16, direction: 0.45, swell: 0.65 }));
    }
    const draw = effect(gpu, shader, { label: 'tma-six-fields', set: {
      ...Object.fromEntries(fields.map(({ ocean }, i) => [`field${i}`, ocean.texture])),
      repeatLinear: fields[0]!.ocean.sampler,
    } });
    return {
      encode(frame: Frame, output: Target | Surface, time: number) {
        for (const field of fields) field.encode(frame, time + 1.25);
        draw.set({ view: { size: [...output.size] } });
        frame.pass(output, draw);
      },
      dispose() {
        draw.dispose();
        for (const field of fields) field.dispose();
      },
    };
  } catch (error) {
    for (const field of fields) field.dispose();
    throw error;
  }
}
