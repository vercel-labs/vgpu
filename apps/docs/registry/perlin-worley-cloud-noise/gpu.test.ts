import { compute, frame, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { createCloudNoise } from './cloud';
import { perlinWorley3Cpu, perlinWorleyDetailCpu, perlinWorleyErodeCpu } from './reference';
import probe from './probe.wgsl';

it('checks periodicity, erosion and the two packed volumes against the reference', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const noise = await createCloudNoise(gpu);
  const errors = storage(gpu, 64 * 16, 'read-write');
  const check = compute(gpu, probe, { set: { errors } });
  try {
    check.dispatch(1);
    const values = new Float32Array(await errors.read());
    values.forEach((v,i) => {
      if (i % 4 === 3) expect(v).toBeCloseTo(perlinWorleyErodeCpu(0.5,[0.5,0.5,0.5]), 6);
      else expect(v).toBe(0);
    });
    frame(gpu, f => noise.encode(f));
    await gpu.settled();
    for (const n of [128,32]) {
      const volume = n === 128 ? noise.base : noise.detail;
      const bytes = new Uint8Array(await volume.read({ mipLevel: 0, region: 'all' }));
      expect(bytes.length).toBe(n**3*4);
      const histogram = Array.from({length:4}, () => new Uint32Array(8));
      for (let i=0; i<bytes.length; i++) histogram[i%4]![bytes[i]! >> 5]!++;
      for (let i=0; i<80; i++) {
        const index = i * 104729 % (n**3);
        const p = (j: number) => (Math.floor(index/n**j)%n+0.5)/n;
        const point = [p(0),p(1),p(2)] as const;
        const ref = n === 128 ? perlinWorley3Cpu(point) : [...perlinWorleyDetailCpu(point),1];
        ref.forEach((x,j) => expect(Math.abs(bytes[index*4+j]! - x*255)).toBeLessThan(0.501));
      }
      console.log('proof:', n, JSON.stringify(histogram.map(h => [...h])));
    }
    noise.dispose();
    expect(() => frame(gpu, f => noise.encode(f))).toThrow(/disposed/);
  } finally { check.dispose(); noise.dispose(); gpu.dispose(); }
});
