import { expect, it } from 'vitest';
import { compute, init, storage } from 'vgpu/node';
import { cdlodMorphCpu, selectCdlod } from './cdlod';
import probe from './probe.wgsl';

it('uses altitude, includes tangency and rejects unsafe transition spacing', () => {
  const count = (y: number) => selectCdlod([0, y, 0], 32, 1, [0, 8]).length;
  expect(count(136)).toBe(4);
  expect(count(136.01)).toBe(1);
  expect(() => selectCdlod([0, 0, 0], 32, 3, [0, 40])).toThrow(/height/);
  expect(() => selectCdlod([0, 0, 0], 32, -1, [0, 0])).toThrow(/depth/);
});

it('covers each leaf once and pairs every interior segment across moving LOD boundaries', () => {
  for (const x of [-512, -158.5, 0, 31.99, 32, 32.01, 491]) {
    const tiles = selectCdlod([x, 20, 37], 1024, 6, [-16, 16]);
    expect(new Set(tiles.map((t) => t.level)).size).toBeGreaterThan(1);
    const coverage = new Uint8Array(64 * 64);
    const edges = new Set<string>();
    for (const tile of tiles) {
      for (let z = tile.z; z < tile.z + tile.size; z += 16) {
        for (let u = tile.x; u < tile.x + tile.size; u += 16) {
          const index = (z + 512) * 4 + (u + 512) / 16;
          coverage[index] = coverage[index]! + 1;
        }
      }
      const point = (i: number, j: number) => {
        const step = tile.size / 4;
        const u = tile.x + i * step,
          v = tile.z + j * step;
        const d = Math.hypot(u - x, 16 * Math.sin(u + v) - 20, v - 37);
        const [a, b] = cdlodMorphCpu([i, j], d, tile.band);
        return [tile.x + a * step, tile.z + b * step] as const;
      };
      for (let k = 0; k < 4; k++)
        for (const side of [0, 4]) {
          for (const [a, b] of [
            [point(k, side), point(k + 1, side)],
            [point(side, k), point(side, k + 1)],
          ] as const) {
            if (String(a) === String(b) || a.some((v, i) => v === b[i] && Math.abs(v) === 512)) continue;
            const key = `${a}:${b}`;
            if (!edges.delete(key)) edges.add(key);
          }
        }
    }
    expect(coverage.every((n) => n === 1)).toBe(true);
    expect(edges.size).toBe(0);
  }
});

it('interpolates to the preceding coarse sample on both axes, including clamped and root bands', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  const results = storage(gpu, 512 * 8, 'read-write');
  const kernel = compute(gpu, probe, { set: { results } });
  try {
    kernel.dispatch(8);
    const actual = new Float32Array(await results.read());
    for (const [layer, t] of [0, 0, 0.25, 0.5, 0.75, 1, 1, 0].entries()) {
      for (let i = 0; i < 64; i++) {
        const grid = [i % 8, Math.floor(i / 8)] as const;
        const expected = grid.map((n) => (1 - t) * n + t * 2 * Math.floor(n / 2));
        const offset = 2 * (64 * layer + i);
        expect([...actual.slice(offset, offset + 2)]).toEqual(expected);
        expect(cdlodMorphCpu(grid, 11 + layer, layer === 7 ? [0, 0] : [12, 16])).toEqual(expected);
      }
    }
  } finally {
    kernel.dispose();
    gpu.dispose();
  }
});
