import { expect, it } from 'vitest';
import { frame, init } from 'vgpu/node';
import { createSphFluid } from '../sph-fluid/sph-fluid';
import { createImplicitViscosity } from './implicit-viscosity';

// Independently assemble the full system in double precision, then eliminate.
function dense(p: number[][], b: number[], mu: number, dt: number) {
  const n = b.length;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Number(i === j)));
  const rho = p.map((x) =>
    p.reduce(
      (s, y) =>
        s + (315 / (64 * Math.PI)) * Math.max(0, 1 - x.reduce((t, v, k) => t + (v - y[k]) ** 2, 0)) ** 3,
      0
    )
  );
  p.forEach((x, i) =>
    p.forEach((y, j) => {
      const d = x.map((v, k) => v - y[k]);
      const r = Math.hypot(...d);
      if (!r || r >= 1) return;
      const c = (450 * dt * mu * (1 - r) ** 2) / (Math.PI * r * rho[i] * rho[j] * (r * r + 0.01));
      d.forEach((v, k) =>
        d.forEach((w, l) => {
          a[3 * i + k][3 * i + l] += v * w * c;
          a[3 * i + k][3 * j + l] -= v * w * c;
        })
      );
    })
  );
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const s = a[j][i] / a[i][i];
        for (let k = i; k < n; k++) a[j][k] -= s * a[i][k];
        b[j] -= s * b[i];
      }
  }
  return b.map((x, i) => x / a[i][i]);
}

it('solves oblique pairs across cell boundaries before advection, including coincident and isolated particles', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const p = [
      [1.9, 2, 2],
      [2.3, 2.2, 2.1],
      [1.6, 2.3, 1.8],
      [1.9, 2, 2],
      [4, 4, 4],
    ];
    const v = p.map((_, i) => [i - 2, 1 - i, i % 2]);
    const pack = (a: number[][]) => new Float32Array(a.flatMap((x) => [...x, 7]));
    const dt = 0.01;
    let solver!: Awaited<ReturnType<typeof createImplicitViscosity>>;
    const fluid = await createSphFluid(gpu, {
      positions: pack(p),
      velocities: pack(v),
      size: [6, 6, 6],
      gravity: [0, -10, 0],
      stiffness: 0,
      viscosity: 38,
      viscositySolver: async (g, input) => {
        solver = await createImplicitViscosity(g, input, { iterations: 20 });
        return solver;
      },
    });
    for (const viscosity of [38, 0]) {
      fluid.reset();
      fluid.set({ viscosity });
      frame(gpu, (f) => fluid.encode(f, dt));
      const expected = dense(
        p,
        v.flatMap(([x, y, z]) => [x, y - 0.1, z]),
        viscosity,
        dt
      );
      expect(await solver.residual()).toBeLessThan(2e-6);
      const speeds = new Float32Array(await fluid.velocities.read());
      const positions = new Float32Array(await fluid.positions.read());
      expected.forEach((value, i) => {
        const k = i + Math.floor(i / 3);
        expect(speeds[k]).toBeCloseTo(value, 4);
        expect(positions[k]).toBeCloseTo(p[Math.floor(i / 3)][i % 3] + dt * value, 5);
      });
      expect(speeds[3]).toBe(7);
    }
    fluid.dispose();
    await expect(solver.residual()).rejects.toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});

it('pours equal volumes, renders the meshed surface and reveals particles without advancing', async (ctx) => {
  const gpu = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 2 } }).catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const { target } = await import('vgpu/node');
    const { createViscosityView } = await import('./demo/viscosity-view');
    const out = target(gpu, { size: [48, 32], format: 'rgba16float' });
    const scene = await createViscosityView(gpu, out);
    out.resize([240, 135]);
    const render = async (particles: boolean) => {
      frame(gpu, (f) => scene.encode(f, out, 0, { particles, viscosity: 160 }));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    };
    const clean = await render(false);
    for (let i = 0; i < 10; i++) frame(gpu, (f) => scene.step(f, 1 / 30));
    const wet = await render(false);
    const dots = await render(true);
    const changed = (a: Float32Array, b: Float32Array) =>
      a.filter((x, i) => Math.abs(x - b[i]) > 0.05).length;
    expect(changed(wet, clean)).toBeGreaterThan(300);
    expect(changed(wet, dots)).toBeGreaterThan(300);
    const [left, right] = await Promise.all(
      scene.positions.map(async (buffer) => new Float32Array(await buffer.read()))
    );
    const active = (p: Float32Array) => p.filter((x, i) => i % 4 === 3 && x === 1).length;
    expect(active(left)).toBeGreaterThan(400);
    expect(active(left)).toBe(active(right));
    expect(changed(left, right)).toBeGreaterThan(10);
    scene.reset();
    expect(changed(await render(false), clean)).toBe(0);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120000);
