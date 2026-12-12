import { expect, it } from 'vitest';
import { frame, init, type Frame, type Target } from 'vgpu/mock';
import { createSkyViewLut } from '../sky-view-lut/sky-view-lut';
import { createAdaptiveCloudLayer } from './adaptive-cloud-layer';

it('refreshes the world chart on wind, translation, weather and light, but never just for rotation', async () => {
  const gpu = await init();
  try {
    const sky = await createSkyViewLut(gpu, { sunDirection: [0,1,0] });
    const clouds = await createAdaptiveCloudLayer(gpu, { sky, size: [320,180] });
    function draw(time: number, angle = 0, x = 0) {
      const targets: Target[] = [];
      frame(gpu, f => {
        sky.encode(f);
        const submit = f.pass.bind(f);
        f.pass = ((arg: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
          targets.push('target' in arg ? arg.target : arg);
          submit(arg as Target, body);
        }) as Frame['pass'];
        const c = Math.cos(angle), s = Math.sin(angle);
        clouds.encode(f, { time, camera: {
          position: [x,4,0], rayForward: [c,0,s], rayRight: [-s,0,c], rayUp: [0,1,0],
        } });
      });
      expect(targets[1]).toBe(clouds.view);
      return targets.filter(t => t === clouds.reflection).length;
    }
    expect(draw(0)).toBe(1);
    clouds.resize([640,360], 2);
    expect(draw(0.01, Math.PI)).toBe(0);
    expect(draw(0.26)).toBe(1);
    expect(draw(0.5)).toBe(0);
    expect(draw(0.5, 0, 20)).toBe(1);
    clouds.set({ coverage: 0.4 });
    expect(draw(0.5, 0, 20)).toBe(1);
    sky.set({ sunDirection: [1,0,0] });
    expect(draw(0.5, 0, 20)).toBe(1);
    expect(draw(0.5, 0, 20)).toBe(0);
    expect(draw(0, 0, 20)).toBe(1);
    expect(() => clouds.set({ top: 0, coverage: 0 })).toThrow(/top/);
    expect(() => clouds.set({ density: -1 })).toThrow(/density/);
    expect(() => clouds.set({ seed: 0.1 })).toThrow(/seed/);
    expect(draw(0, 0, 20)).toBe(0);
    clouds.set({ bottom: 2, top: 4, density: 0.8, seed: 7, windSpeed: 0 });
    expect(draw(0)).toBe(1);
    expect(draw(300)).toBe(0);
    sky.set({ sunDirection: [1,0.0017,0], sunIlluminance: [1.001,1,1] });
    expect(draw(301)).toBe(0);
    sky.set({ sunDirection: [1,0.003,0] });
    expect(draw(302)).toBe(1);
    sky.set({ sunIlluminance: [1.02,1,1] });
    expect(draw(303)).toBe(1);
    clouds.dispose();
    sky.dispose();
  } finally { gpu.dispose(); }
});
