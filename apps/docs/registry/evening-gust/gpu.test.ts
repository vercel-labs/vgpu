import { expect, it } from 'vitest';
import { init, frame, target } from 'vgpu/node';
import { createEveningGust } from './scene';
it('moves the grass, restores the card pose and redraws portrait after resize', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_VALIDATE === 'require' || process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [320, 180], format: 'rgba8unorm' });
    const scene = await createEveningGust(gpu, out);
    async function capture(time: number, stepped = true) {
      frame(gpu, (f) => scene.encode(f, out, time, stepped));
      await gpu.settled();
      const data = new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
      expect(new Set(data).size).toBeGreaterThan(120);
      return data;
    }
    const first = await capture(0);
    const other = await capture(1);
    expect(other.slice(320 * 120 * 4).some((v, i) => Math.abs(v - first[i + 320 * 120 * 4]!) > 20)).toBe(
      true,
    );
    expect((await capture(0)).every((v, i) => v === first[i])).toBe(true);
    // Compare temporal changes over the open band beneath the canopy, not moving grass.
    let prior: Int16Array | undefined;
    let change = 0,
      samples = 0,
      signal = 0;
    for (let i = 0; i < 8; i++) {
      const t = i / 30;
      const a = await capture(t);
      const b = await capture(t, false);
      const difference = Int16Array.from(a, (v, j) => v - b[j]!);
      for (let y = 62; y < 80; y++)
        for (let x = 130; x < 214; x++) {
          const j = (320 * y + x) * 4;
          signal += Math.abs(difference[j]!);
          if (prior) {
            change += Math.abs(difference[j]! - prior[j]!);
            samples++;
          }
        }
      prior = difference;
    }
    console.info({ signal, meanExtraChange: change / samples });
    expect(signal).toBeGreaterThan(0);
    expect(change / samples).toBeLessThan(1);
    out.resize([160, 240]);
    await capture(0.5);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
