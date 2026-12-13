import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import { parallaxTrace, parallaxVisibility } from './parallax-occlusion-mapping';
import shader from './probe.wgsl';

it('refines the first crossing and follows the light from the hit', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [128, 131], format: 'rgba32float' });
    effect(gpu, shader).draw({ target: output });
    const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
    for (const col of [0, 64]) {
      const z = col ? 0.3125 : 0.02;
      const slope = 0.1 * Math.sqrt(1 - z * z) / Math.max(z, 0.05);
      for (const [row, depth] of [0.63, 1, 0].entries()) {
        const j = ((128 + row) * 128 + col) * 4;
        expect(pixels[j]).toBeCloseTo(-depth * slope, 5);
        expect(pixels[j + 1]).toBeCloseTo(depth, 5);
        expect(pixels[j + 2]).toBe(col ? 14 : 16); // 13.5 rounds up
        expect(pixels[j + 3]).toBeCloseTo(0.6 * slope, 5);
      }
    }
    let max = 0;
    let shadow = 0;
    for (let i = 0; i < 128 ** 2; i++) {
      const u = (i % 128 + 0.5) / 128;
      const v = (Math.floor(i / 128) + 0.5) / 128;
      const field = (x: number, y: number) => 0.5 + 0.35 * Math.sin(21 * x) * Math.cos(14 * y);
      const ray = parallaxTrace([0.8, 0.48, 0.36], 0.1, 8, v > 0.5 ? 32 : 16, ([x, y]) => field(u + x, v + y));
      const a = u + ray.offset[0];
      const b = v + ray.offset[1];
      const light = parallaxVisibility([-0.96, 0, 0.28], ray.depth, 0.1, 8, ([x, y]) => field(a + x, b + y));
      max = Math.max(max, ...[a, b, ray.depth].map((x, j) => Math.abs(pixels[i * 4 + j]! - x)));
      shadow = Math.max(shadow, Math.abs(light - pixels[i * 4 + 3]!));
    }
    process.stdout.write(JSON.stringify({ max, shadow }) + '\n');
    expect(max).toBeLessThan(0.0001);
    expect(shadow).toBeLessThan(0.001);
  } finally {
    gpu.dispose();
  }
});
