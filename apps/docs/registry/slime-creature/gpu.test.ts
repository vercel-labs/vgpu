import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createSlimeCreature } from './scene';
import { meta } from './meta';
it('renders separate green lobes around an exposed tabletop, then restores the initial mesh', async (context) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const out = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const scene = await createSlimeCreature(gpu, out);
    out.resize([320, 180]);
    async function render() {
      frame(gpu, (f) => scene.encode(f, out, 0));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    const start = await render();
    const s = scene.slime;
    for (let i = 0; i < 45; i++) s.advance(1 / 30);
    function green(p: Float32Array, x: number) {
      let n = 0;
      for (let y = 45; y < 140; y++) {
        const k = 4 * (320 * y + x);
        if (p[k + 1]! > p[k]! + 0.16) n++;
      }
      return n;
    }
    const settled = await render();
    expect(green(settled, 160)).toBeGreaterThan(20);
    s.slice();
    for (let i = 0; i < 32; i++) s.advance(1 / 30);
    const cut = await render();
    expect(green(cut, 160)).toBeLessThan(5);
    expect(green(cut, 105)).toBeGreaterThan(15);
    expect(green(cut, 210)).toBeGreaterThan(10);
    s.reset();
    expect((await render()).every((v, i) => v === start[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120000);
