import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import * as s from './sdf-operators';
import probe from './probe.wgsl';

it('matches the double field, blends, transforms and normals', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [256, 9], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const values = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    pass.dispose();
    const worst = Array<number>(9).fill(0);
    for (let i = 0; i < 256; i++) {
      const a = (i - 128) / 64,
        b = a / 2 + 0.25,
        p: s.SdfPoint = [a, b, a * a - 0.5],
        h: s.SdfPoint = [1, 0.75, 1.5];
      const rows = [
        [
          s.sdfSphere(p, 1),
          s.sdfBox(p, h),
          s.sdfRoundedBox(p, h, 0.25),
          s.sdfCapsule(p, [-1, -0.75, -1.5], h, 0.5),
        ],
        [
          s.sdfTorus(p, 1, 0.5),
          s.sdfCone(p, 1, 2),
          s.sdfPlane(p, [0, 1, 0], 0.25),
          s.sdfCapsule(p, h, h, 0.25),
        ],
        [s.sdfUnion(a, b), s.sdfIntersection(a, b), s.sdfSubtract(a, b), s.sdfSmoothUnion(a, b, 0)],
        [
          s.sdfSmoothUnion(a, b, 0.5),
          s.sdfSmoothIntersection(a, b, 0.5),
          s.sdfSmoothSubtract(a, b, 0.5),
          s.sdfTwistBound(-2, 3),
        ],
        s.sdfTwist(p, -2),
        s.sdfRepeat(p, h),
        s.sdfMirror(p),
        s.sdfNormal(p, h),
        s.sdfNormalTetra([...p, 1]),
      ];
      rows.forEach((row, j) =>
        row.forEach((v, k) => {
          worst[j] = Math.max(worst[j]!, Math.abs(values[(256 * j + i) * 4 + k]! - v));
        })
      );
    }
    console.log('maximum errors by row', worst);
    expect(Math.max(...worst)).toBeLessThan(1e-5);
  } finally {
    gpu.dispose();
  }
});
