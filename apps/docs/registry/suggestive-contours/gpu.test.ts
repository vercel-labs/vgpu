import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import probe from './probe.wgsl';
import { suggestiveContourTest, suggestiveContourValue } from './suggestive-contours';

// Differentiate a local Monge patch numerically. Its height is minus the
// Taylor polynomial of II and C. Project the fixed eye onto the moving plane.
function reference(x: number, y: number, z: number, h: number) {
  const a = h * x,
    b = h * y;
  const slopeX = -2 * a,
    slopeY = b;
  const projection = (z - slopeX * (x - a) - slopeY * (y - b)) / (1 + slopeX ** 2 + slopeY ** 2);
  const u = x - a + projection * slopeX,
    v = y - b + projection * slopeY;
  const metric = u * u + v * v + (u * slopeX + v * slopeY) ** 2;
  return (
    ((2 + 3 * a - 2 * b) * u * u + 2 * (-2 * a + 4 * b) * u * v + (-1 + 4 * a + b) * v * v) /
    (metric * Math.hypot(1, slopeX, slopeY))
  );
}
it('matches a moving tangent-plane finite difference, including back and axial views', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [41, 5], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    pass.dispose();
    const c = { u: [1, 0, 0], v: [0, 1, 0], k1: 2, k2: -1, derivative: [3, -2, 4, 1] };
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 41; i++) {
        const x = Math.cos(i * 0.17),
          y = Math.sin(i * 0.17),
          z = j - 1,
          h = 1e-5;
        const k = i === 40 ? 0 : reference(x, y, z, 0),
          d = i === 40 ? 0 : (reference(x, y, z, h) - reference(x, y, z, -h)) / (2 * h);
        const n = [0, 0, 1],
          view = i === 40 ? n : [x, y, z];
        const accepted = z > 0 && d / (1 + z * z) > 0.6;
        const test = suggestiveContourTest(n, view, c, 0.6);
        expect(suggestiveContourValue(n, view, c)).toBeCloseTo(k, 6);
        expect(test.derivative).toBeCloseTo(d, 5);
        expect(test.accepted).toBe(accepted);
        const index = (j * 41 + i) * 4;
        expect(data[index]).toBeCloseTo(k, 4);
        expect(data[index + 1]).toBeCloseTo(d, 4);
        expect(data[index + 2]).toBe(+accepted);
      }
  } finally {
    gpu.dispose();
  }
});
