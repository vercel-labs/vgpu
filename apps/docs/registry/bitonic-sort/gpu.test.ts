import { afterAll, beforeAll, expect, it } from 'vitest';
import { frame, init, storage } from 'vgpu/node';
import { bitonicSortCpu, bitonicSortGreater, bitonicSortWires, createBitonicSort } from './bitonic-sort';

let gpu: Awaited<ReturnType<typeof init>> | undefined;
let reason: string;
beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    reason = `Native WebGPU unavailable: ${error}`;
  }
});
afterAll(() => gpu?.dispose());

it('mirrors the second run only for the initial split and keeps pairs intact', () => {
  expect(bitonicSortWires(5, 4, true)).toEqual([9, 14]);
  expect(bitonicSortWires(5, 4, false)).toEqual([9, 13]);
  expect(bitonicSortGreater([1, 9], [1, 2])).toBe(true);
  expect(bitonicSortGreater([1, 9], [2, 0])).toBe(false);
});

it('orders equal keys by value without dropping duplicates', () => {
  expect([...bitonicSortCpu(new Uint32Array([3, 8, 1, 9, 1, 2, 1, 2]))]).toEqual([1, 2, 1, 2, 1, 9, 3, 8]);
});

// Mutation table: each isolated change to bitonic-sort.wgsl failed the
// 255-pair comparison below on native WebGPU (2026-12-15).
//   a.x > b.x → a.x < b.x                  reversed key order
//   a.y > b.y → a.y < b.y                  wrong tie-break
//   stride - 1u - offset → offset           second run not reversed
for (const count of [1, 2, 3, 5, 8, 31, 255, 256, 257, 1025, 16385]) {
  it(`sorts ${count} pairs exactly, preserving input and tail`, async context => {
    if (!gpu) return context.skip(reason);
    const data = new Uint32Array(count * 2 + 2);
    for (let i = 0; i < count; i++) {
      data[2 * i] = i % 7 === 0 ? 0xffffffff : (i * 29) % 17;
      data[2 * i + 1] = Math.imul(count - i, 0x9e3779b1);
    }
    const input = storage(gpu, data.byteLength, 'read-write');
    const output = storage(gpu, data.byteLength, 'read-write');
    const sort = await createBitonicSort(gpu, { count });
    try {
      input.write(data);
      output.write(new Uint32Array(data.length).fill(42));
      frame(gpu, f => sort.encode(f, input, output));
      await gpu.settled();
      const result = new Uint32Array(await output.read());
      expect(result.slice(0, -2)).toEqual(bitonicSortCpu(data.subarray(0, -2)));
      expect([...result.slice(-2)]).toEqual([42, 42]);
      expect(new Uint32Array(await input.read())).toEqual(data);
    } finally {
      sort.dispose();
    }
  });
}

it('rejects invalid calls, supports rebinding in one frame and leaves buffers alive', async context => {
  if (!gpu) return context.skip(reason);
  for (const count of [0, 1.5, NaN, 2 ** 23 + 1]) {
    await expect(createBitonicSort(gpu, { count })).rejects.toThrow(/count/);
  }
  const sort = await createBitonicSort(gpu, { count: 3 });
  const a = storage(gpu, 24, 'read-write');
  const b = storage(gpu, 24, 'read-write');
  const small = storage(gpu, 16, 'read-write');
  a.write(new Uint32Array([3, 8, 1, 9, 1, 2]));
  frame(gpu, f => {
    expect(() => sort.encode(f, a, a)).toThrow(/distinct/);
    expect(() => sort.encode(f, small, b)).toThrow(/bytes/);
    expect(() => sort.encode(f, a, small)).toThrow(/bytes/);
    sort.encode(f, a, b);
    sort.encode(f, b, a);
  });
  await gpu.settled();
  sort.dispose();
  sort.dispose();
  frame(gpu, f => expect(() => sort.encode(f, a, b)).toThrow(/disposed/));
  for (const buffer of [a, b]) expect([...new Uint32Array(await buffer.read())]).toEqual([1, 2, 1, 9, 3, 8]);
});
