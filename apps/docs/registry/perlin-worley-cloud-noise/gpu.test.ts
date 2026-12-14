import { compute, frame, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { createCloudNoise } from './cloud';
import { perlinWorley3Cpu, perlinWorleyDetailCpu, perlinWorleyErodeCpu, perlinWorleyDilateCpu, perlinWorleyGradientCpu, perlinWorleyBandCpu } from './reference';
import probe from './probe.wgsl';

it('checks periodicity, erosion and the two packed volumes against the reference', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const noise = await createCloudNoise(gpu);
  const errors = storage(gpu, 64 * 32, 'read-write');
  const check = compute(gpu, probe, { set: { errors } });
  try {
    check.dispatch(1);
    const values = new Float32Array(await errors.read());
    let seam = 0;
    for (let i=0;i<64;i++) {
      const w = [(i+1)/64, ((i*7+3)%64)/64, ((i*13+5)%64)/64] as const;
      const d = (i*19%64)/64;
      const expected = [perlinWorleyErodeCpu(d,w), perlinWorleyDilateCpu(d,w),
        perlinWorleyGradientCpu(w,6), perlinWorleyBandCpu(w,12)];
      expected.forEach((v,k) => expect(values[8*i+k]).toBeCloseTo(v,5));
      for (let k=4;k<8;k++) seam = Math.max(seam,values[8*i+k]!);
    }
    console.log('proof: max seam delta',seam);
    expect(seam).toBeLessThan(0.00007);
    await expect(createCloudNoise(gpu,{detailSize:17})).rejects.toThrow(/detailSize/);
    await expect(createCloudNoise(gpu,{baseSize:0})).rejects.toThrow(/baseSize/);
    const small = await createCloudNoise(gpu,{baseSize:64,detailSize:16});
    try {
      frame(gpu,f => small.encode(f));
      expect((await small.base.read({mipLevel:0,region:'all'})).byteLength).toBe(64**3*4);
      expect((await small.detail.read({mipLevel:0,region:'all'})).byteLength).toBe(16**3*4);
    } finally { small.dispose(); }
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
