import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolve } from './reference';
import { createTemporalReprojectionAa, temporalJitter } from './temporal-reprojection-aa';

const size = [16, 8] as const;
const [width, height] = size;
const image = (pixel: (x: number, y: number) => number[]) =>
  Array.from({ length: width * height }, (_, i) => pixel(i % width, Math.floor(i / width))).flat();
const grey = (v: number) => [v, v, v, 1];
const still = image(() => [0, 0, 1, 1]);
const format = 'rgba16float';
let gpu: Awaited<ReturnType<typeof init>>;
let unavailable: unknown;
beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    unavailable = error;
  }
});
beforeEach(ctx => {
  if (!gpu) ctx.skip(String(unavailable));
});
afterAll(() => gpu?.dispose());

// All fixtures are zero or normalized binary fractions exactly representable in half precision.
function half(v: number) {
  if (!v) return 0;
  const e = Math.floor(Math.log2(Math.abs(v)));
  return (v < 0 ? 32768 : 0) + (e + 15) * 1024 + (Math.abs(v) / 2 ** e - 1) * 1024;
}
const shader = prepareShader(`
  @group(0) @binding(0) var src: texture_2d<f32>;
  @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
    return textureLoad(src, vec2i(p.xy), 0);
  }`);
function fixture(progressive = false) {
  const aa = createTemporalReprojectionAa(gpu, { size, feedback: 0.75, progressive });
  const input = target(gpu, { size, format });
  const motion = target(gpu, { size, format });
  const src = texture(gpu, { kind: '2d', size, format, usage: ['copy_dst', 'texture_binding'] });
  const copy = effect(gpu, shader, { set: { src } });
  function upload(data: number[], dest: typeof input) {
    gpu.gpu.queue.writeTexture({ texture: src.gpu }, Uint16Array.from(data, half), { bytesPerRow: width * 8 }, { width, height });
    frame(gpu, f => f.pass(dest, copy));
  }
  return { aa, input, motion, run(data: number[], vectors = still) {
    upload(data, input);
    upload(vectors, motion);
    frame(gpu, f => aa.encode(f, input, motion));
    return aa.texture.color.readFloats({ mipLevel: 0, region: 'all' });
  } };
}

it('reprojects fractional signed motion, rejects disocclusion and clamps chroma at borders', async () => {
  const { run } = fixture();
  const old = image((x,y) => [x / 16, y / 8, (x + y) % 2, 1]);
  const current = image((x,y) => [(x % 4) / 4, ((y + x) % 5) / 8, (y % 3) / 4, 0.5]);
  const flow = image((x,y) => [x % 2 ? -1.25 : 0.5, 0.75, +(y !== 4), 0]);
  expect(Array.from(await run(old))).toEqual(old);
  const result = await run(current, flow);
  const expected = resolve(width, current, flow, old, 0.75);
  const error = Math.max(...expected.map((v,i) => Math.abs(v - result[i]!)));
  console.log('temporal max error', error);
  expect(error).toBeLessThan(0.001);
});

it('moves a step two pixels right with no trailing pixel', async () => {
  const { run } = fixture();
  const edge = (n: number) => image(x => grey(+(x >= n)));
  await run(edge(4));
  expect(Array.from(await run(edge(6), image(() => [-2, 0, 1, 1])))).toEqual(edge(6));
});

it('converges on a static slanted edge and averages unrelated progressive samples', async () => {
  const { run, aa } = fixture();
  expect(temporalJitter(0)[1]).toBeCloseTo(-1 / 6);
  expect(temporalJitter(1)[0]).toBe(-0.25);
  const expected = new Float64Array(width * height * 4);
  let result: ArrayLike<number> = [];
  let reference: number[] = [];
  for (let i = 0; i < 32; i++) {
    const [dx, dy] = temporalJitter(i);
    const current = image((x,y) => grey(+(x + dx > 3.25 + (y + dy) * 0.75)));
    current.forEach((v,k) => { expected[k] = expected[k]! + v / 32; });
    aa.set({ feedback: i / (i + 1) });
    reference = i ? resolve(width, current, still, reference, i / (i + 1)) : current;
    result = await run(current);
  }
  const error = Math.max(...expected.map((v,i) => Math.abs(result[i]! - v)));
  console.log('32 samples max error', error);
  const interior = expected.slice(width * 4, -width * 4);
  const interiorError = Math.max(...interior.map((v,i) => Math.abs(result[i + width * 4]! - v)));
  console.log('interior max error', interiorError);
  // At the top and bottom there may be no opposite colour in the clipped neighbourhood.
  expect(interiorError).toBeLessThan(0.005);
  expect(Math.max(...reference.map((v,i) => Math.abs(result[i]! - v)))).toBeLessThan(0.005);
  expect(error).toBeLessThanOrEqual(0.125);
  const progressive = fixture(true);
  await progressive.run(image(() => grey(1)));
  expect((await progressive.run(image(() => grey(0))))[0]).toBe(0.5);
});

it('keeps valid history on bad options and invalidates on reset or resize', async () => {
  const { aa, run, input, motion } = fixture();
  expect(() => aa.texture).toThrow(/encode/);
  await run(still);
  const previous = aa.texture;
  expect(() => aa.set({ feedback: NaN })).toThrow(/feedback/);
  expect(() => aa.resize([0, 1])).toThrow(/size/);
  expect(aa.texture).toBe(previous);
  aa.reset();
  expect(() => aa.texture).toThrow(/encode/);
  frame(gpu, f => {
    aa.encode(f, input, motion);
    expect(() => aa.encode(f, input, motion)).toThrow(/frame/);
  });
  await gpu.settled();
  aa.resize([3, 2]);
  expect(() => aa.texture).toThrow(/encode/);
  aa.dispose();
  aa.dispose();
  expect(() => aa.reset()).toThrow(/dispose/);
});
