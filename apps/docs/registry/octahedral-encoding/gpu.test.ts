import { expect, it } from 'vitest';
import { compute, init, storage } from 'vgpu/node';
import { octDecode, octEncode, octEncodePrecise, octWrap } from './octahedral-encoding';
import shader from './probe.wgsl';

it('projects both hemispheres, selects accurate grid points and wraps all borders', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const data = new Float32Array(4096 * 4);
    for (let i = 0; i < 4096; i++) {
      data.set([Math.cos(i), Math.sin(i * 0.97), Math.sin(i * 1.23), i % 2 ? 8 : 12], i * 4);
    }
    data.set([0, 0, -1, 8, 0, 0, 0, 12]);
    const inputs = storage(gpu, data.byteLength, 'read');
    inputs.write(data);
    const outputs = storage(gpu, data.byteLength * 3, 'read-write');
    const pass = compute(gpu, shader, { set: { inputs, outputs } });
    pass.dispatch(64);
    const values = new Float32Array(await outputs.read());
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const n = [data[i]!, data[i + 1]!, data[i + 2]!] as const;
      const p = octEncode(n);
      const bits = data[i + 3]!;
      const q = 2 ** (bits - 1) - 1;
      const actual = [values[3 * i + 2]!, values[3 * i + 3]!] as const;
      const error = (a: readonly number[]) => Math.hypot(...a.map((x, k) => x - octDecode(p)[k]!));
      const reference = [...p, ...actual, ...octDecode([1.5 * n[0], 1.5 * n[1]]), 0, ...octWrap([3 * n[0], 3 * n[1]]), 0, 0];
      max = Math.max(max, ...reference.map((x, k) => Math.abs(values[3 * i + k]! - x)),
        ...actual.map(x => Math.abs(x - Math.round(x * q) / q)),
        error(octDecode(actual)) - error(octDecode(octEncodePrecise(n, bits))));
    }
    expect(max).toBeLessThan(0.000002);
  } finally {
    gpu.dispose();
  }
});
