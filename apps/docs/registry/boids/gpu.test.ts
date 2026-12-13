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
    const dimensions = [8,7,6] as const;
    const obstacle = [9,9,9,1] as const, goal = [2,2,2] as const;
    // A close pair (separation), a pair on the cutoff (alignment and cohesion),
    // a lone seeker, two obstacle distances and a fast wall crossing.
    const positions = new Float32Array([2,2,2,0, 2.5,2,2,0, 6,4,2,0, 6,6,2,0,
      2,5,2,0, 9,9,9,0, 9,9,11,0, 15.9,1,1,0]);
    const velocities = new Float32Array(positions.length);
    velocities[10] = 1; velocities[28] = 5;
    const flock = await createBoids(gpu,{dimensions,positions,velocities,goal,obstacle,radius:2});
    const expected = boidsReference(positions,velocities,dimensions,2,3,0.1,goal,obstacle);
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
