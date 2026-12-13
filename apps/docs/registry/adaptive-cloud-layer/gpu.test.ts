import { expect, it } from 'vitest';
import { init, effect, target, frame } from 'vgpu/node';
import { createSkyViewLut } from '../sky-view-lut/sky-view-lut';
import { createAdaptiveCloudLayer } from './adaptive-cloud-layer';
import { hemisphere, slab, skyGain } from './reference';
import probe from './probe.wgsl';

it('checks the chart and optics, empty sky and independent repeated frames', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const test = effect(gpu, probe);
    const result = target(gpu, { size: [2,1], format: 'rgba16float' });
    for (const [u,v] of [[0.75,0], [0.2,0.3], [0.6,0.85]] as const) {
      test.set({ params: { direction: hemisphere(u,v), height: v } });
      frame(gpu, f => f.pass(result, test));
      const pixels = await result.color.readFloats({ mipLevel: 0, region: 'all' });
      [u,v,...slab(0.5, Math.log(2)/16),skyGain(v)].forEach((x,i) => expect(pixels[i]).toBeCloseTo(x, 2));
    }
    const sky = await createSkyViewLut(gpu, { sunDirection: [0,0.6,0.8] });
    const clouds = await createAdaptiveCloudLayer(gpu, { sky, size: [257,129], coverage: 0 });
    const camera = { position: [0,4,0], rayForward: [1,0.3,0], rayRight: [0,0,1], rayUp: [-0.15,0.5,0] } as const;
    const draw = async (time: number) => {
      frame(gpu, f => { sky.encode(f); clouds.encode(f, { time, camera }); });
      return Promise.all([clouds.view, clouds.reflection].map(t => t.color.readFloats({ mipLevel: 0, region: 'all' })));
    };
    for (const data of await draw(0)) expect(data.every((x,i) => x === Number(i%4 === 3))).toBe(true);
    clouds.set({ coverage: 0.8 });
    const first = await draw(2);
    await draw(140);
    expect(() => clouds.set({ coverage: 2 })).toThrow(/coverage/);
    expect(() => clouds.resize([0, 2])).toThrow(/size/);
    expect(clouds.view.size).toEqual([65,33]);
    const again = await draw(2);
    first.forEach((data,i) => {
      expect(data.every(Number.isFinite)).toBe(true);
      expect(data.some((x,j) => j%4 === 3 && x < 0.5)).toBe(true);
      expect(data.every((x,j) => x === again[i]![j])).toBe(true);
    });
    clouds.resize([100,60], 2);
    expect(clouds.view.size).toEqual([50,30]);
    await draw(0);
    clouds.dispose(); clouds.dispose(); sky.dispose();
  } finally { gpu.dispose(); }
});
