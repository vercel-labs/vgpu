import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { blackbodyChromaCpu, blackbodyColorCpu, blackbodyLuminanceCpu } from './blackbody-color';
import probe from './probe.wgsl';
import { planckReference } from './reference';

it('refuses temperatures that are not above zero', () => {
  expect(() => blackbodyColorCpu(0, 1500)).toThrow('kelvin');
  expect(() => blackbodyLuminanceCpu(1500, Number.NaN)).toThrow('reference');
});

it('turns from red through white to blue', () => {
  const [r1, g1, b1] = blackbodyChromaCpu(1200);
  expect(r1).toBeGreaterThan(10 * g1);
  expect(b1).toBe(0);
  const daylight = blackbodyChromaCpu(6504);
  daylight.forEach((c) => expect(Math.abs(c - 1)).toBeLessThan(0.05));
  const [r3, , b3] = blackbodyChromaCpu(15000);
  expect(b3).toBeGreaterThan(2 * r3);
});

it('matches Planck’s law integrated against the CIE observer on the GPU', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const count = 384; // 700 to 19850 kelvin
    const results = storage(gpu, 16 * count, 'read-write');
    compute(gpu, probe, { set: { results } }).dispatch(count / 64);
    const data = new Float32Array(await results.read());
    const base = planckReference(1500).luminance;
    let colour = 0, stops = 0, twin = 0;
    for (let i = 0; i < count; i++) {
      const kelvin = 700 + 50 * i;
      const { rgb, luminance } = planckReference(kelvin);
      rgb.forEach((c, k) => { colour = Math.max(colour, Math.abs(data[4 * i + k]! - Math.max(0, c))); });
      stops = Math.max(stops, Math.abs(Math.log2(data[4 * i + 3]! / (luminance / base))));
      blackbodyChromaCpu(kelvin).forEach((c, k) => { twin = Math.max(twin, Math.abs(data[4 * i + k]! - c)); });
      twin = Math.max(twin, Math.abs(data[4 * i + 3]! / blackbodyLuminanceCpu(kelvin, 1500) - 1));
    }
    expect(colour).toBeLessThan(0.035);
    expect(stops).toBeLessThan(0.012);
    expect(twin).toBeLessThan(0.0005);
  } finally {
    gpu.dispose();
  }
});
