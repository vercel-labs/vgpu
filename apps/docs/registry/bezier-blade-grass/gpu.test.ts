import { it, expect } from 'vitest';
import { meta } from './meta';
import probe from './probe.wgsl';
import { init, frame, target, compute, storage } from 'vgpu/node';
import { createGrassView } from './demo/view';
import * as ref from './reference';
it('preserves length and rejects invalid input before changing wind', async (ctx) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_VALIDATE === 'require') throw error;
    return undefined;
  });
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const output = target(gpu, { size: [320, 180], format: 'rgba8unorm' });
    const view = await createGrassView(gpu, output, 0);
    const { grass } = view;
    expect(() => grass.set({ wind: 8, camera: { eye: [0, 0, 0], viewProjection: new Float32Array(2) } })).toThrow(
      'camera',
    );
    frame(gpu, (f) => view.encode(f, output, 0, 1 / 60));
    await gpu.settled();
    const counts = new Uint32Array(await grass.args.read());
    expect(counts[1]).toBeGreaterThan(0);
    expect(counts[5]).toBeGreaterThan(0);
    const data = new Float32Array(await grass.blades.read());
    for (let i = 0; i < 1200; i += 12) {
      const h = data[i + 3]!;
      const v = ref.bezierBladeForces([0, h, 0], h, [data[i + 9]!, 0, -data[i + 7]!], [0, 0, 0]);
      const curve = ref.bezierBladeValidate([v[0] * (1 / 60), h + v[1] * (1 / 60), v[2] * (1 / 60)], h);
      curve.tip.forEach((x, j) => expect(data[i + 4 + j]).toBeCloseTo(x, 5));
      expect(data[i + 8]).toBeCloseTo(curve.middle[1], 5);
    }
    view.dispose();
  } finally {
    gpu.dispose();
  }
});
it('matches the reference for force, correction, strip geometry and each visibility test', async (ctx) => {
  const gpu = await init().catch(() => undefined);
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const result = storage(gpu, 64 * 24 * 4);
    const kernel = compute(gpu, probe, { set: { result } });
    kernel.dispatch(1);
    const data = new Float32Array(await result.read());
    for (let i = 0; i < 64; i++) {
      const t = i / 63,
        tip = [t, 1 - 1.3 * t, 0.25] as const,
        axis = [1, 0, 0] as const,
        out = [2, 0, 0, 1] as const;
      const c = ref.bezierBladeValidate(tip, 1),
        tan = ref.bezierBladeTangent(c.middle, c.tip, t);
      const expected = [
        ...c.tip,
        c.middle[1],
        ...ref.bezierBladeForces(tip, 1, axis, [-1, 0, 0.5]),
        ref.bezierBladeTaper(t),
        ...ref.bezierBladePoint(c.middle, c.tip, t),
        ref.bezierBladeRootOcclusion(t),
        ...tan,
        +ref.bezierBladeOrientationVisible(
          [t / Math.hypot(...tip), tip[1] / Math.hypot(...tip), 0.25 / Math.hypot(...tip)],
          axis,
        ),
        ...ref.bezierBladeShadingNormal(tan, axis),
        +ref.bezierBladeDistanceVisible(3, 10, t),
        +ref.bezierBladeFrustumVisible(out, [0, 0, t - 0.5, 1], out),
        0, // Negative w, even when the clip margin exceeds |w|.
        1, // Just outside the unpadded right edge.
        -0.32, // Eq. 7: (1 - |−.6|) × .8 × −1.
      ];
      expected.forEach((v, j) => expect(data[24 * i + j], `sample ${i}, lane ${j}`).toBeCloseTo(v, 4));
    }
  } finally {
    gpu.dispose();
  }
});
