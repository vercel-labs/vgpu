import { expect, it } from 'vitest';
import { init, target, effect } from 'vgpu/node';
import { sdfSoftShadowsCpu, sdfSoftShadowsAmbientOcclusionCpu } from './sdf-soft-shadows';
import type { SdfOperatorsPoint } from '../sdf-operators/sdf-operators';
import probe from './probe.wgsl';
import { renderThumbnail } from './render-thumbnail';
it('matches the double profile, short march and local occlusion', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [256, 1], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const values = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    pass.dispose();
    let worst = 0;
    for (let i = 0; i < 256; i++) {
      const p: SdfOperatorsPoint = [0.5 + i / 256, 0, 0],
        n: SdfOperatorsPoint = [0, 1, 0];
      const field = ([x, y, z]: SdfOperatorsPoint) => Math.hypot(x, y - 2, z) - 1;
      const march = (width: number, minStep: number, maxSteps: number) =>
        sdfSoftShadowsCpu(p, n, { near: 0.002, far: 8, width, minStep, maxSteps }, field);
      const cpu = [march(0.04, 0.004, 256), march(0.15, 0.02, 32), sdfSoftShadowsAmbientOcclusionCpu(p, n, 2, field)];
      cpu.forEach((v, j) => {
        worst = Math.max(worst, Math.abs(values[4 * i + j]! - v));
      });
    }
    console.log('maximum visibility error', worst);
    expect(worst).toBeLessThan(0.0001);
  } finally {
    gpu.dispose();
  }
});

it('keeps the outer penumbra smooth above the rod crossing', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const width = 1280;
    const out = target(gpu, { size: [width, 720], format: 'rgba8unorm' });
    await renderThumbnail(gpu, out);
    const pixels = await out.color.read({ mipLevel: 0, region: 'all' });
    const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    // The broad left arc should vary slowly vertically. A skipped minimum
    // leaves thin bright ridges (second difference 50/255 on the old card).
    let peak = 0;
    let lowest = 255;
    let highest = 0;
    for (let y = 250; y < 410; y++) {
      for (let x = 350; x < 421; x++) {
        const k = 4 * (y * width + x);
        const red = bytes[k]!;
        lowest = Math.min(lowest, red);
        highest = Math.max(highest, red);
        peak = Math.max(peak, Math.abs(bytes[k - 4 * width]! + bytes[k + 4 * width]! - 2 * red));
      }
    }
    expect(highest - lowest).toBeGreaterThan(100);
    expect(peak).toBeLessThan(16);
  } finally {
    gpu.dispose();
  }
});
