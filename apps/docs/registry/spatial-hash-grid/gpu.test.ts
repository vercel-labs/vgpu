import { expect, it } from 'vitest';
import { compute, frame, init, storage } from 'vgpu/node';
import { spatialHashNeighbours } from './reference';
import { createSpatialHashGrid } from './spatial-hash-grid';
import probe from './tests/probe.wgsl';

it('matches every neighbour exactly once across random and clustered rebuilds', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const options = { dimensions: [11,7,5], count: 512, cellSize: 2 } as const;
    await expect(createSpatialHashGrid(gpu, {...options, cellSize: 0})).rejects.toThrow('cellSize');
    const grid = await createSpatialHashGrid(gpu, options);
    const {counts, offsets, indices} = grid;
    const positions = storage(gpu, 8192, 'read-write');
    const hits = storage(gpu, 512*512*4, 'read-write');
    const check = compute(gpu, probe, { set: {positions, offsets, counts, indices, hits} });
    await check.compile();
    let seed = 17;
    for (const span of [24, 2]) {
      const points = Float32Array.from({length:2048}, () => ((seed = seed*16807%2147483647)/2147483647)*span - 1);
      points.set([3,4,2,0, -1,2,9,0, 5,4,2,0]);
      // Pairs straddle every adjacent face, edge and corner of cell (2,2,2).
      let slot = 12;
      for (const x of [-1,0,1]) for (const y of [-1,0,1]) for (const z of [-1,0,1]) {
        if (!x && !y && !z) continue;
        for (const reach of [0.875, 1.125]) {
          points.set([5+x*reach, 5+y*reach, 5+z*reach, 0], slot);
          slot += 4;
        }
      }
      positions.write(points);
      hits.write(new Uint32Array(512*512));
      frame(gpu, f => {
        expect(() => grid.encode(f,counts)).toThrow('positions');
        grid.encode(f,positions);
        f.computePass({label:'query'}, pass => pass.dispatch(check,8));
      });
      const result = new Uint32Array(await hits.read());
      const expected = new Uint32Array(result.length);
      for (let i=0; i<512; i++) for (const j of spatialHashNeighbours(points,i,2)) expected[i*512+j]=1;
      expect(result.findIndex((v,i) => v !== expected[i])).toBe(-1);
      const starts = new Uint32Array(await offsets.read());
      const sizes = new Uint32Array(await counts.read());
      const ids = new Uint32Array(await indices.read());
      for (const [key,id] of [[100,0],[319,1]] as const) {
        expect(ids.slice(starts[key],starts[key]!+sizes[key]!)).toContain(id);
      }
    }
    check.dispose();
    grid.dispose(); grid.dispose();
  } finally { gpu.dispose(); }
});
