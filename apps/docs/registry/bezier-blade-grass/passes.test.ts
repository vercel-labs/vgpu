import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createBezierBladeGrass } from './bezier-blade-grass';
import { grassCamera } from './demo/view';
import { meta } from './meta';
import * as ref from './reference';

const n = 4096;
const camera = grassCamera(16 / 9);
const options = { maxBlades: n, size: 12, surface: new Float32Array(4), wind: 0, range: 13, lod: 4, tolerance: 0.05 };
function project(x: number, y: number, z: number) {
  const m = camera.viewProjection;
  const row = (i: number) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!;
  return [row(0), row(1), row(2), row(3)] as const;
}

// Compare membership, not the order of parallel atomic reservations.
function expectedBuckets(data: Float32Array) {
  const near: number[] = [],
    far: number[] = [];
  for (let id = 0; id < n; id++) {
    const i = id * 12;
    const x = data[i]!,
      y = data[i + 1]!,
      z = data[i + 2]!;
    const dx = camera.eye[0] - x,
      dy = camera.eye[1] - y,
      dz = camera.eye[2] - z;
    const d = Math.hypot(dx, dz);
    if (d >= options.range * (1 - (id % 32) / 32)) continue;
    if (Math.abs(dx * data[i + 7]! + dz * data[i + 9]!) > 0.9 * Math.hypot(dx, dy, dz)) continue;
    const tx = data[i + 4]!,
      ty = data[i + 5]!,
      tz = data[i + 6]!;
    const mid = project(x + tx / 4, y + data[i + 8]! / 2 + ty / 4, z + tz / 4);
    if (ref.bezierBladeFrustumVisible(project(x, y, z), mid, project(x + tx, y + ty, z + tz), options.tolerance))
      (d < options.lod ? near : far).push(id * 3);
  }
  return [near, far];
}

it('equation 7 attenuates opposing wind by the absolute cosine', () => {
  // Both vectors have unit length: (1 - |−.6|) × .8 = .32.
  expect(ref.bezierBladeWind([0.6, 0.8, 0], 1, [-1, 0, 0])[0]).toBeCloseTo(-0.32, 12);
});

it('keeps roots and estimated length through gusts, thins into the right LOD and draws nonzero strips', async (ctx) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_VALIDATE === 'require') throw error;
    return undefined;
  });
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const field = await createBezierBladeGrass(gpu, options);
    const picture = target(gpu, { size: [256, 144], format: 'rgba8unorm', depth: true });
    field.set({ camera });
    const advance = (dt: number) =>
      frame(gpu, (f) => {
        field.simulate(f, dt);
      });
    advance(0);
    const rest = new Float32Array(await field.blades.read());
    expect(() => field.set({ wind: 8, windDirection: [0, 0] })).toThrow('windDirection');
    expect(() => field.set({ stiffness: -1 })).toThrow('stiffness');
    for (let s = 0; s < 6; s++) advance(0.1);
    const calm = new Float32Array(await field.blades.read());
    field.reset();
    field.set({ wind: 3, windDirection: [0, 7] });
    for (let s = 0; s < 6; s++) advance(0.1);
    const data = new Float32Array(await field.blades.read());
    advance(0);
    expect(new Float32Array(await field.blades.read())).toEqual(data);
    // Reconstruct the travelling wave for +Z and compare the whole 18-step response.
    for (let i = 0; i < 12 * 32; i += 12) {
      const h = data[i + 3]!;
      const front = [data[i + 9]!, 0, -data[i + 7]!] as const;
      let tip: readonly [number, number, number] = [0, h, 0];
      for (let k = 1; k <= 18; k++) {
        const across = -data[i]!;
        const phase = 1.9 * data[i + 2]! + 0.84 * across - 3.6 * k / 30;
        const gust = 0.58 + 0.48 * Math.sin(phase + Math.sin(2.1 * across)) + 0.15 * Math.sin(3.2 * phase + across);
        const wind = [-1.44 * h * Math.sin(1.7 * phase), 0, 9 * h * gust] as const;
        tip = ref.bladeStep(tip, h, front, wind, 4, 1 / 30).tip;
      }
      tip.forEach((x, j) => expect(data[i + 4 + j]).toBeCloseTo(x, 4));
    }
    let drift = 0,
      lean = 0,
      minY = Infinity;
    for (let i = 0; i < data.length; i += 12) {
      const x = data[i + 4]!,
        y = data[i + 5]!,
        z = data[i + 6]!,
        m = data[i + 8]!;
      const length = (2 * Math.hypot(x, y, z) + m + Math.hypot(x, y - m, z)) / 3;
      drift = Math.max(drift, Math.abs(length / data[i + 3]! - 1));
      minY = Math.min(minY, y);
      lean += (z - calm[i + 6]!) / data[i + 3]!;
    }
    expect(data.every((v, i) => i % 12 >= 4 || v === rest[i])).toBe(true);
    expect(minY).toBeGreaterThanOrEqual(0);
    expect(drift).toBeLessThan(1e-5);
    expect(lean / n, 'wind along +Z').toBeGreaterThan(0.15);
    const counts = new Uint32Array(await field.args.read());
    const indices = new Uint32Array(await field.visible.read());
    expectedBuckets(data).forEach((expected, bucket) => {
      expect(expected.length).toBeGreaterThan(0);
      expect(counts[bucket * 4 + 1], `LOD ${bucket} count`).toBe(expected.length);
      expect([...indices.slice(bucket * n, bucket * n + expected.length).sort()]).toEqual(expected);
    });
    const other = grassCamera(1.4);
    frame(gpu, (f) => f.pass({ target: picture, clear: [0, 0, 0, 1] }, (pass) => field.draw(pass, other)));
    const pixels = await picture.color.read({ mipLevel: 0, region: 'all' });
    expect(pixels.filter((x, i) => i % 4 === 1 && x > 0).length, 'covered pixels').toBeGreaterThan(1000);
    field.reset();
    for (let s = 0; s < 18; s++) advance(1 / 30);
    const fine = new Float32Array(await field.blades.read());
    expect(
      data.every((v, i) => Math.abs(v - fine[i]!) < 1e-5),
      'substep parity',
    ).toBe(true);
    field.dispose();
  } finally {
    gpu.dispose();
  }
});
