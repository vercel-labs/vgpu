import { expect, it } from 'vitest';
import { compute, init, storage } from 'vgpu/node';
import { cellularNoise2Cpu, cellularNoise3Cpu, cellularNoise2TiledCpu, cellularNoise3TiledCpu } from './cellular-noise';
import probe from './probe.wgsl';
import { pcgHash2dCpu } from '../pcg-hash/pcg-hash';

it('counts repeated copies as separate feature points even for a unit tile', () => {
  const [a,b] = pcgHash2dCpu([0,0]);
  const x = (a >>> 16)/65536, y = (b >>> 16)/65536;
  expect(cellularNoise2TiledCpu([x,y],[1,1])).toEqual({ f1: 0, f2: 1, id: a });
  expect(cellularNoise2TiledCpu([x+0.25,y],[1,1])).toEqual({ f1: 0.25, f2: 0.75, id: a });
});

it('rejects invalid fields', () => {
  expect(() => cellularNoise2Cpu([NaN, 0])).toThrow(/p must/);
  expect(() => cellularNoise3TiledCpu([0, 0, 0], [1, 0, 3])).toThrow(/period/);
});

it('matches exhaustive distances, ids and exact three-axis repeats', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  // Exhaustive search found the runner-up in the x=-2 column (first
  // eight, 2D) or z=-2 slab (last eight, 3D), relative to floor(p).
  const rare = [
    [14,-18,0], [-72,-97,0], [-47,-65,0], [171,153,0],
    [163,-17,0], [201,35,0], [12,15,0], [179,182,0],
    [150,-30,-50], [6,171,33], [172,48,92], [-220,205,-89],
    [-59,-85,71], [-140,38,-26], [128,52,13], [-119,2,-68],
  ] as const;
  const count = 1024 + rare.length;
  const positions = new Float32Array(count*4);
  for (let i=0; i<count; i++) {
    positions.set(rare[i-1024] ?? [(i%257-128)/16, (i*41%313-156)/16, (i*73%349-174)/16],i*4);
  }
  const inputs = storage(gpu,positions.byteLength,'read');
  inputs.write(positions);
  const out = storage(gpu, count * 6 * 16, 'read-write');
  const kernel = compute(gpu, probe, { set: { inputs, results: out } });
  try {
    kernel.dispatch(Math.ceil(count / 64));
    const data = await out.read();
    const values = new Float32Array(data);
    const ids = new Uint32Array(data);
    let error = 0;
    for (let i = 0; i < count; i++) {
      const x = positions[4*i]!, y = positions[4*i+1]!, z = positions[4*i+2]!;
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
