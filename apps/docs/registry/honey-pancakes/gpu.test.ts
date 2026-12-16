import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { meta } from './meta';
import { createBreakfast } from './scene';

it('pours over a clean stack, freezes and resets after resize', async (context) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const scene = await createBreakfast(gpu, output);
    output.resize([256, 144]);
    async function render(dt: number) {
      frame(gpu, (f) => scene.encode(f, output, dt));
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    const opening = await render(0);
    scene.reset();
    const clean = await render(0);
    const changes = (a: Float32Array) => a.filter((v, i) => i % 4 === 1 && Math.abs(v - clean[i]!) > 0.08).length;
    expect(changes(opening)).toBeGreaterThan(500);
    for (let i = 0; i < 90; i++) frame(gpu, (f) => scene.encode(f, output, 1 / 30));
    const poured = await render(0);
    expect(changes(poured)).toBeGreaterThan(250);
    expect((await render(0)).every((v, i) => v === poured[i])).toBe(true);
    // A full ring at the highest rate: the guided rope alone cannot reach
    // the bottom third of the image. Check for actual SPH overflow there.
    for (let i = 0; i < 240; i++) {
      frame(gpu, (f) => scene.encode(f, output, 1 / 30, { yaw: 0.8, zoom: 1, rate: 1.5 }));
    }
    const shifted = await render(0);
    const changed = (v: number, i: number) => i % 4 === 1 && Math.abs(v - clean[i]!) > 0.08;
    expect(shifted.filter((v, i) => i >= 96 * 256 * 4 && changed(v, i)).length).toBeGreaterThan(25);
    expect(
      shifted.filter((v, i) => i < 20 * 256 * 4 && (i / 4) % 256 < 115 && changed(v, i)).length
    ).toBeGreaterThan(20);
    scene.reset();
    expect((await render(0)).every((v, i) => v === clean[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 60000);
