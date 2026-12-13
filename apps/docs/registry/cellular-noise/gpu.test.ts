import { expect, it } from 'vitest';
import { compute, init, storage } from 'vgpu/node';
import { cellularNoise2Cpu, cellularNoise3Cpu, cellularNoise2TiledCpu, cellularNoise3TiledCpu } from './cellular-noise';
import probe from './probe.wgsl';

it('rejects invalid fields', () => {
  expect(() => cellularNoise2Cpu([NaN, 0])).toThrow(/p must/);
  expect(() => cellularNoise3TiledCpu([0, 0, 0], [1, 0, 3])).toThrow(/period/);
});

it('matches exhaustive distances, ids and exact three-axis repeats', async ctx => {
  const gpu = await init().catch(() => undefined);
  if (!gpu) return ctx.skip('no adapter');
  const count = 1024;
  const out = storage(gpu, count * 6 * 16, 'read-write');
  const kernel = compute(gpu, probe, { set: { results: out } });
  try {
    kernel.dispatch(count / 64);
    const data = await out.read();
    const values = new Float32Array(data);
    const ids = new Uint32Array(data);
    let error = 0;
    for (let i = 0; i < count; i++) {
      const x = (i % 257 - 128) / 16, y = ((i * 41) % 313 - 156) / 16, z = ((i * 73) % 349 - 174) / 16;
      const refs = [cellularNoise2Cpu([x,y]), cellularNoise3Cpu([x,y,z]),
        cellularNoise2TiledCpu([x,y],[5,3]), cellularNoise3TiledCpu([x,y,z],[5,3,7])];
      refs.forEach(({f1,f2,id}, j) => {
        const base = i * 24 + j * 4;
        error = Math.max(error, Math.abs(values[base]! - f1), Math.abs(values[base+1]! - f2));
        expect(ids[base+2]).toBe(id);
        if (j >= 2) expect(ids.slice(base,base+3)).toEqual(ids.slice(base+8,base+11));
      });
    }
    console.log('max distance error', error);
    expect(error).toBeLessThan(1e-6);
  } finally { kernel.dispose(); gpu.dispose(); }
});
