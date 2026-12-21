import { it, expect } from 'vitest';
import { init, frame } from 'vgpu/node';
import { boidsReference } from './reference';
import { createBoids } from './boids';

it('checks hand-built steering cases against all pairs, including reset and rejected updates', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const size = [16,14,12] as const;
    const obstacle = [9,9,9,1] as const, goal = [2,2,2] as const;
    // A close pair (separation), a pair on the cutoff (alignment and cohesion),
    // a lone seeker, two obstacle distances and a fast wall crossing.
    const positions = new Float32Array([2,2,2,0, 2.5,2,2,0, 6,4,2,0, 6,6,2,0,
      2,5,2,0, 9,9,9,0, 9,9,11,0, 15.9,1,1,0]);
    const velocities = new Float32Array(positions.length);
    velocities[10] = 1; velocities[28] = 5;
    const flock = await createBoids(gpu,{size,positions,velocities,goal,obstacle,radius:2});
    const expected = boidsReference(positions,velocities,size,2,3,0.1,goal,obstacle);
    expect(expected.velocities[0]).toBeCloseTo(-0.35);
    expect(expected.velocities[13]).toBeCloseTo(-0.2-0.06/Math.sqrt(2));
    expect(expected.velocities[10]).toBeCloseTo(0.8);
    expect(expected.velocities[17]).toBeCloseTo(-0.06);
    expect(expected.velocities[20]).toBeCloseTo(1.2-0.06/Math.sqrt(3));
    expect(() => flock.set({goal:[0,0,0], obstacle:[0,1,2,-1]})).toThrow('obstacle');
    for (let run=0;run<2;run++) {
      frame(gpu,f=>flock.encode(f,0.1));
      for (const key of ['positions','velocities'] as const) {
        const actual = new Float32Array(await flock[key].read());
        actual.forEach((x,i)=>expect(x,`${key}[${i}]`).toBeCloseTo(expected[key][i]!,5));
      }
      flock.reset();
    }
    flock.dispose();
  } finally { gpu.dispose(); }
});

it('checks separation reach, opposite coincident impulses, independent box and both walls', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const positions = new Float32Array([2,2,2,0, 3.2,2,2,0, 0.02,6,6,0, 9.48,6,6,0, 6,8,2,0, 6,8,2,0]);
    const velocities = new Float32Array(positions.length);
    velocities[8] = -1;
    velocities[12] = 1;
    const flock = await createBoids(gpu, { size:[9.5,10,10], radius:2, positions, velocities,
      weights:{goal:0, alignment:0, cohesion:0, avoid:0} });
    expect(()=>flock.set({weights:{separation:1,avoid:NaN}})).toThrow('weights.avoid');
    frame(gpu, f=>flock.encode(f,0.1));
    const v = new Float32Array(await flock.velocities.read());
    const p = new Float32Array(await flock.positions.read());
    expect(v[0], 'pair at 0.6 radius').toBeCloseTo(0);
    expect([v[8],v[12]]).toEqual([1,-1]);
    expect(p[8]).toBeCloseTo(0.12, 6);
    expect(p[12]).toBeCloseTo(9.38, 5);
    expect(Math.hypot(...v.slice(16,19))).toBeCloseTo(0.8);
    for(let i=16;i<19;i++) expect(v[i]! + v[i+4]!).toBeCloseTo(0);
    flock.reset();
    flock.set({weights:{separation:0,cohesion:2}});
    frame(gpu, f=>flock.encode(f,0.1));
    const changed = new Float32Array(await flock.velocities.read());
    expect(changed[0]).toBeCloseTo(0.24);
    expect(Math.hypot(...changed.slice(16,19))).toBe(0);
    flock.dispose();
  } finally {gpu.dispose();}
});

it('turns slow outward motion before contact and caps extreme speed on another axis', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const sim = await createBoids(gpu, {
      positions: new Float32Array([1.875, 0.25, 1, 0]),
      velocities: new Float32Array([1, -4, 512, 0]),
      size: [2, 3, 4], maxSpeed: 1024, weights: { goal: 0 },
    });
    frame(gpu, (f) => sim.encode(f, 1 / 16));
    expect([...new Float32Array(await sim.positions.read())]).toEqual([1.8125, 0.5, 2, 0]);
    expect([...new Float32Array(await sim.velocities.read())]).toEqual([-1, 4, 16, 0]);
    // Both reflected components now point inward and must not flip again.
    frame(gpu, (f) => sim.encode(f, 1 / 16));
    expect([...new Float32Array(await sim.positions.read())]).toEqual([1.75, 0.75, 3, 0]);
    sim.dispose();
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
    const goal = [-1, 6, -1 / 32] as const;
    const positions = new Float32Array([...goal, 0]);
    const velocities = new Float32Array([1, -1, 1, 0]);
    const sim = await createBoids(gpu, { positions, velocities, size, goal });
    const expected = boidsReference(positions, velocities, size, 1, 3, dt, goal, [0, 0, 0, 0]);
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
