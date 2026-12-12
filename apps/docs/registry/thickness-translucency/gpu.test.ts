import { it, expect } from 'vitest';
import { init, storage, compute } from 'vgpu/node';
import { thicknessTranslucency, thicknessTranslucencyUniform } from './thickness-translucency';
import { reference } from './reference';
import probe from './probe.wgsl';
const eye = [0, 0, 1] as const;
it('matches the worked values and rejects invalid fields without editing options', () => {
  expect(thicknessTranslucency(eye, [0, 0, -1], eye, 0.5)).toBeCloseTo(0.2298, 8);
  expect(thicknessTranslucency(eye, eye, eye, 0.5)).toBe(0.025);
  expect(thicknessTranslucency(eye, eye, eye, 0)).toBe(0);
  for (const [name, value] of Object.entries({ scale: NaN, ambient: -1, power: 0, distortion: 1.1 })) {
    const opts = Object.freeze({ [name]: value });
    expect(() => thicknessTranslucencyUniform(opts)).toThrow(`thickness-translucency: invalid ${name}`);
  }
  expect(() => thicknessTranslucency(eye, eye, eye, -1)).toThrow('thickness');
  expect(() => thicknessTranslucency([0, 0, 0], eye, eye, 1)).toThrow('normal');
});
it('matches scalar reference over front and back directions and masks', async (ctx) => {
  const gpu = await init().catch(() => undefined);
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const output = storage(gpu, 65 * 4);
    const kernel = compute(gpu, probe, { set: { output } });
    for (const settings of [
      thicknessTranslucencyUniform(),
      { distortion: 0.07, power: 2.5, scale: 3, ambient: 0.18 },
    ]) {
      kernel.set({ settings });
      kernel.dispatch(1);
      const data = new Float32Array(await output.read());
      expect(data[64], 'upper clamp').toBeCloseTo(settings.ambient + settings.scale, 5);
      expect(thicknessTranslucency([0, 0, -1], [0, 0, -1], eye, 1, settings)).toBe(settings.ambient + settings.scale);
      data.subarray(0, 64).forEach((value, i) => {
        const t = i / 63,
          len = Math.hypot(0.3, t - 0.6);
        const l = [0.3 / len, 0, (t - 0.6) / len] as const;
        const n = [0, 0.6, 0.8] as const;
        const expected = reference(
          n,
          l,
          eye,
          1 - t,
          settings.distortion,
          settings.power,
          settings.scale,
          settings.ambient,
        );
        expect(value).toBeCloseTo(expected, 5);
        expect(thicknessTranslucency(n, l, eye, 1 - t, settings)).toBeCloseTo(expected, 10);
      });
    }
  } finally {
    gpu.dispose();
  }
});
