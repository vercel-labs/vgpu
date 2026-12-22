import { expect, it } from 'vitest';
import { frame, init } from 'vgpu/node';
import { sphReference } from './reference';
import { createSphFluid, sphPoly6, sphSpikyGradient, sphViscosityLaplacian } from './sph-fluid';

it('normalizes the 3D kernels and cuts off at the support radius', () => {
  expect(sphPoly6(0, 1)).toBeCloseTo(1.56668147, 7);
  expect(sphSpikyGradient([0, 0, 0], 1)).toEqual([0, 0, 0]);
  expect(sphSpikyGradient([0, 0.5, 0], 1)[1]).toBeCloseTo(-45 / (4 * Math.PI));
  expect(sphViscosityLaplacian(0, 2)).toBeCloseTo(45 / (32 * Math.PI));
  for (const r of [1, 1.1]) {
    expect(sphPoly6(r, 1)).toBe(0);
    expect(sphSpikyGradient([r, 0, 0], 1)).toEqual([0, 0, 0]);
    expect(sphViscosityLaplacian(r, 1)).toBe(0);
  }
});

// Mutation checks on Metal: first mismatching lane and absolute error (tolerance 0.00005).
// Omit self contribution       density[0]  1.62412
// Reverse pressure             density[0]  0.13578
// Remove viscosity             density[0]  0.00111
// Integrate with old velocity  density[0]  0.04830
// Remove bounce sign           position[16] 0.02916
it('matches all pairs across a grid corner, coincidence, cell changes and opposite wall impacts', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const p = [1.24, 1.24, 1.24, 0, 1.6, 1.5, 1.3, 0, 2.4, 1.3, 1.3, 0, 1.6, 1.5, 1.3, 0, 0.01, 4.99, 3, 0];
    const v = [3, 1, 0, 0, 0, 1, 2, 0, 0, 0, -1, 0, 1, 0, 0, 0, -4, 3, 0, 0];
    const options = {
      positions: new Float32Array(p),
      velocities: new Float32Array(v),
      size: [5, 5, 5],
      radius: 1.25,
      mass: 2,
      restDensity: 1,
      stiffness: 32,
      viscosity: 0.7,
      restitution: 0.4,
    } as const;
    await expect(createSphFluid(gpu, { ...options, radius: 0 })).rejects.toThrow('radius');
    const fluid = await createSphFluid(gpu, options);
    options.positions.fill(0);
    expect(() => fluid.set({ viscosity: -1 })).toThrow('viscosity');
    const check = async (buffer: typeof fluid.positions, expected: number[]) => {
      const actual = new Float32Array(await buffer.read());
      expected.forEach((value, i) => expect(actual[i], `lane ${i}`).toBeCloseTo(value, 4));
    };
    const start = [...p];
    let density: number[] = [];
    frame(gpu, (f) => {
      expect(() => fluid.encode(f, -1)).toThrow('dt');
      for (const dt of [0.01, 0.006, 0.012]) {
        const gravity = [2, -dt * 1000, 0] as const;
        fluid.set({ gravity });
        fluid.encode(f, dt);
        density = sphReference(p, v, dt, gravity);
      }
    });
    await check(fluid.densities, density);
    await check(fluid.positions, p);
    await check(fluid.velocities, v);
    fluid.reset();
    await check(fluid.densities, [0, 0, 0, 0, 0]);
    await check(fluid.positions, start);
    await check(fluid.velocities, Array.from(options.velocities));
    fluid.dispose();
    fluid.dispose();
    expect(() => fluid.reset()).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});

it('lets an underdense pair fall without tension and preserves the fourth lane', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const positions = new Float32Array([2, 3, 2, 7, 2.4, 3, 2, 9]);
    const fluid = await createSphFluid(gpu, { positions, size: [5, 5, 5] });
    frame(gpu, (f) => fluid.encode(f, 1 / 120));
    const result = new Float32Array(await fluid.positions.read());
    expect(result).toEqual(new Float32Array([2, 3 - 9.81 / 14400, 2, 7, 2.4, 3 - 9.81 / 14400, 2, 9]));
    fluid.dispose();
  } finally {
    gpu.dispose();
  }
});

it('turns slow outward motion before contact and caps extreme speed on another axis', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const sim = await createSphFluid(gpu, {
      positions: new Float32Array([1.875, 0.25, 1, 0]),
      velocities: new Float32Array([1, -4, 512, 0]),
      size: [2, 3, 4], gravity: [0, 0, 0], restitution: 0.25,
    });
    frame(gpu, (f) => sim.encode(f, 1 / 16));
    expect([...new Float32Array(await sim.positions.read())]).toEqual([1.859375, 0.3125, 1.25, 0]);
    expect([...new Float32Array(await sim.velocities.read())]).toEqual([-0.25, 1, 4, 0]);
    // Both reflected components now point inward and must not flip again.
    frame(gpu, (f) => sim.encode(f, 1 / 16));
    expect([...new Float32Array(await sim.positions.read())]).toEqual([1.84375, 0.375, 1.5, 0]);
    sim.dispose();

    // At radius 2 the normal band is 0.5, but the thin z axis permits only 0.125.
    const thin = await createSphFluid(gpu, {
      positions: new Float32Array([0.375, 1, 0.25, 7]),
      velocities: new Float32Array([-1, 512, 512, 9]),
      size: [4, 4, 0.5], radius: 2, gravity: [0, 0, 0], restitution: 1,
    });
    frame(gpu, (f) => thin.encode(f, 1 / 16));
    expect([...new Float32Array(await thin.positions.read())]).toEqual([0.4375, 1.5, 0.375, 7]);
    expect([...new Float32Array(await thin.velocities.read())]).toEqual([1, 8, 2, 9]);
    frame(gpu, (f) => thin.encode(f, 1 / 16));
    expect([...new Float32Array(await thin.positions.read())]).toEqual([0.5, 2, 0.25, 7]);
    thin.dispose();
  } finally {
    gpu.dispose();
  }
});

it('handles inward motion from outside both walls and allows re-entry', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const dt = 1 / 16;
    const size = [5, 5, 5] as const;
    const gravity = [0, 0, 0] as const;
    const expected = { positions: [-1, 6, -1 / 32, 0], velocities: [1, -1, 1, 0] };
    const sim = await createSphFluid(gpu, {
      positions: new Float32Array(expected.positions),
      velocities: new Float32Array(expected.velocities),
      size, gravity, restitution: 0.4,
    });
    sphReference(expected.positions, expected.velocities, dt, gravity);
    frame(gpu, (f) => sim.encode(f, dt));
    // Only z travels far enough to enter the box this step.
    expect([...expected.positions]).toEqual([-15 / 16, 5 + 15 / 16, 1 / 32, 0]);
    for (const key of ['positions', 'velocities'] as const) {
      const actual = new Float32Array(await sim[key].read());
      expect(actual).toEqual(new Float32Array(expected[key]));
    }
    sim.dispose();
  } finally {
    gpu.dispose();
  }
});
