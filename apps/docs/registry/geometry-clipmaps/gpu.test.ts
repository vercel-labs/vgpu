import { expect, it } from 'vitest';
import { compute, init, storage } from 'vgpu/node';
import { clipmapVertexCpu, createGeometryClipmaps } from './clipmap';
import probe from './probe.wgsl';

it('matches every vertex and pairs every interior edge, including negative snaps', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const mesh = createGeometryClipmaps(gpu, { levels: 3, size: 32 });
  const points = storage(gpu, mesh.vertices*32,'read-write');
  const kernel = compute(gpu, probe, { set: { points } });
  try {
    expect(() => mesh.uniform([NaN,0])).toThrow(/camera/);
    const path = Array.from({length:64}, (_,i) => i*0.0371-1.1);
    for (const x of [-2.125,-2,-0.125,0,1.875,2,3.875,4,...path,99999.937,-100000.13]) {
      const grid = mesh.uniform([Math.fround(x), Math.fround(3.5-x)]);
      kernel.set({grid});
      kernel.dispatch(mesh.vertices/64);
      const data = new Float32Array(await points.read());
      const open = new Map<string, number>();
      let error = 0, worldError = 0;
      for (let i=0; i<mesh.vertices; i++) {
        const p = clipmapVertexCpu(grid,i);
        p.xz.forEach((v,j) => { worldError = Math.max(worldError, Math.abs(v-data[i*8+j]!)); });
        error = Math.max(error, Math.abs(p.level-data[i*8+2]!), Math.abs(p.blend-data[i*8+3]!));
        p.relative.forEach((v,j) => { error = Math.max(error, Math.abs(v-data[i*8+4+j]!)); });
        const key = (k: number) => `${data[k*8]},${data[k*8+1]}`;
        const a = key(i), b = key(i%3 === 2 ? i-2 : i+1);
        if (a === b) continue;
        const edge = a < b ? `${a}:${b}` : `${b}:${a}`;
        const balance = (open.get(edge) ?? 0) + (a < b ? 1 : -1);
        if (balance === 0) open.delete(edge);
        else open.set(edge,balance);
      }
      // World positions round to 1/128 cell at 100 km. View offsets must not.
      expect(worldError).toBeLessThan(Math.abs(x)>10000 ? 0.008 : 2e-5);
      expect(error).toBeLessThan(2e-5);
      // Only the outermost perimeter has no matching opposite edge.
      expect(open.size).toBe(4*grid.size);
      const [cx,cz] = grid.camera.map(v => 8*Math.floor(v/8));
      for (const [edge,balance] of open) {
        const [a,b] = edge.split(':').map(k => k.split(',').map(Number));
        const vertical = a![0]===b![0] && Math.abs(a![0]!-cx!)===64;
        const horizontal = a![1]===b![1] && Math.abs(a![1]!-cz!)===64;
        expect((vertical || horizontal) && Math.abs(balance)===1).toBe(true);
      }
    }
  } finally { kernel.dispose(); mesh.dispose(); gpu.dispose(); }
});
