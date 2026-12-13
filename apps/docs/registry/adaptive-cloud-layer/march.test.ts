import { expect, it } from 'vitest';
import { effect, frame, init, sampler, target, texture } from 'vgpu/node';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import { hemisphere, slabSky } from './reference';
import march from './passes/march.wgsl';

it('bounds the actual march in a white furnace, shadows a dense slab and maps chart rays to the view', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const sky = await createSkyViewLut(gpu, { sunDirection: [0.8,0.6,0] });
    const params = skyViewLutUniform(sky);
    const linear = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
    const volume = texture(gpu, { kind: '3d', size: [1,1,1], format: 'rgba8unorm', usage: ['texture_binding','copy_dst'] });
    gpu.gpu.queue.writeTexture({ texture: volume.gpu }, new Uint8Array([255,255,255,255]), {}, [1,1,1]);
    const white = target(gpu, { size: [1,1], format: 'rgba16float' });
    const black = target(gpu, { size: [1,1], format: 'rgba16float' });
    frame(gpu, f => {
      f.pass({ target: white, clear: [1,1,1,1] }, () => {});
      f.pass({ target: black, clear: [0,0,0,1] }, () => {});
    });
    // All-one shape and weather, no erosion: density is constant throughout
    // the middle of the layer, well beyond the first few optical depths.
    const size = [16,8] as const;
    const out = target(gpu, { size, format: 'rgba16float' });
    const draw = effect(gpu, march, { set: { tiled: linear, skySampler: linear,
      transmittance: white, shapeNoise: volume, detailNoise: volume, weatherMap: white, curlNoise: white } });
    async function render(density: number, lit: boolean, chart: boolean, forward: number[]) {
      draw.set({
        skyView: lit ? black : white,
        sky: { ...params, sunIlluminance: lit ? [1,1,1] : [0,0,0] },
        view: { eye: [0,params.groundRadius + 2.38,0], forward, right: [0,0,0], up: [0,0,0], size, chart: Number(chart) },
        layer: { bottom: 1.6, top: 4.2, density, coverage: 1, shapeScale: 7, detailScale: 1.1,
          weatherScale: 80, wind: 0, detailStrength: 0, groundRadius: params.groundRadius,
          curlStrength: 0, detailLodDistance: 8, typeBias: 0, seed: 0, offsetX: 0, offsetZ: 0 },
      });
      frame(gpu, f => f.pass(out, draw));
      return out.color.readFloats({ mipLevel: 0, region: 'all' });
    }
    const furnace = await render(1,false,false,[0,1,0]);
    for (let i = 0; i < furnace.length; i += 4) {
      const t = furnace[i+3]!;
      expect(t).toBeLessThan(0.02);
      for (const value of furnace.slice(i,i+3)) {
        expect(value + t).toBeLessThanOrEqual(1.001);
        expect(Math.abs(value - slabSky(t,1,0.3,2.6))).toBeLessThan(0.006);
      }
    }
    const thin = await render(0.35,true,false,[0.8,0.6,0]);
    const thick = await render(1,true,false,[0.8,0.6,0]);
    expect(thin[0]! / (1-thin[3]!)).toBeGreaterThan(1.5 * thick[0]! / (1-thick[3]!));
    const chart = await render(0.35,true,true,[0,1,0]);
    for (const [x,y] of [[8,3],[12,3],[3,2]] as const) {
      const view = await render(0.35,true,false,hemisphere((x+0.5)/16,(y+0.5)/8));
      const k = (y*16+x)*4;
      expect(view[k]).toBeCloseTo(chart[k]!,3);
    }
  } finally { gpu.dispose(); }
});
