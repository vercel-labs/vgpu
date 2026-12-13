import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createRockyCoast } from './rocky-coast';

it('renders a finite and deterministic coast from a fresh history', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [320, 180], format: 'rgba16float' });
    async function capture() {
      const coast = await createRockyCoast(gpu, output.size);
      try {
        frame(gpu, f => coast.encode(f, output, 0, 0));
        const read = { mipLevel: 0, region: 'all' } as const;
        for (const t of coast.images) expect((await t.color.readFloats(read)).every(Number.isFinite)).toBe(true);
        return await output.color.readFloats(read);
      } finally {
        coast.dispose();
      }
    }
    const a = await capture();
    const b = await capture();
    expect(a.every((v, i) => Number.isFinite(v) && v === b[i])).toBe(true);
    expect(a.some((v, i) => i % 4 === 0 && v > 0.5)).toBe(true);
    expect(a.some((v, i) => i % 4 === 0 && v < 0.25)).toBe(true);
  } finally {
    gpu.dispose();
  }
});
