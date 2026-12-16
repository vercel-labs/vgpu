/**
 * Mutation checks on Metal, 2026-12-16: each single change fails the RGB oracle.
 * Broken variant                       | first red error at (0,0), limit < 3 bytes
 * -------------------------------------|-----------------------------------------
 * Drop tensor cross term               | 17.12
 * Collapse Gaussian to its centre      |  4.88
 * Force a circular kernel              | 17.12
 * Give all means equal weight          |  5.88
 * Duplicate first four sectors at +q   |  5.12
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { effect, frame, init, target, texture } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createAnisotropicKuwahara } from './anisotropic-kuwahara';
import tensorShader from './passes/tensor.wgsl';
import orientationShader from './passes/orientation.wgsl';
import { reference } from './reference';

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
afterAll(() => gpu?.dispose());

it('matches the CPU integral on colour edges, grain and clamped borders', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  const size = [31, 23] as const;
  const data = new Uint8Array(size[0] * size[1] * 4);
  for (let y = 0; y < size[1]; y++) {
    for (let x = 0; x < size[0]; x++) {
      const grain = (x * 31 + y * 17 + x * y * 3) % 53;
      const red = x + y > 24 ? 170 : 20;
      data.set([red + grain, 200 - red, (x * 5 + y * 3) % 157, 139], (x + y * size[0]) * 4);
    }
  }
  const src = texture(gpu, { kind: '2d', size, format: 'rgba8unorm', usage: ['texture_binding', 'copy_dst'] });
  gpu.gpu.queue.writeTexture({ texture: src.gpu }, data, { bytesPerRow: size[0] * 4 }, size);
  const copy = effect(gpu, prepareShader(`
    @group(0) @binding(0) var src: texture_2d<f32>;
    @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
      return textureLoad(src, vec2i(p.xy), 0);
    }`), { set: { src } });
  const input = target(gpu, { size, format: 'rgba8unorm' });
  const output = target(gpu, { size, format: 'rgba8unorm' });
  const filter = createAnisotropicKuwahara(gpu);
  for (const [radius, sectors] of [[6, 8], [4, 4]] as const) {
    filter.set({ radius, sectors });
    frame(gpu, current => {
      current.pass(input, copy);
      filter.encode(current, input, output);
    });
    const bytes = await output.color.read({ mipLevel: 0, region: 'all' });
    for (const [x, y] of [[0, 0], [30, 22], [13, 11], [14, 11], [15, 7], [20, 16], [19, 20], [4, 9]] as const) {
      const offset = 4 * (y * size[0] + x);
      const expected = reference(data, size[0], x, y, radius, sectors);
      expected.forEach((v, c) => expect(Math.abs(bytes[offset + c]! - v), `${x},${y} rgb[${c}]`).toBeLessThan(3));
      expect(bytes[offset + 3]).toBe(139);
    }
  }
  filter.dispose();
});

it('rejects invalid settings, aliasing and stale sizes; preserves a constant after resize', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  const filter = createAnisotropicKuwahara(gpu);
  expect(() => filter.set({ radius: NaN })).toThrow(/radius/);
  expect(() => filter.set({ sectors: 5 as 4 })).toThrow(/sectors/);
  const input = target(gpu, { size: [1, 1], format: 'rgba8unorm' });
  const output = target(gpu, { size: [1, 1], format: 'rgba8unorm' });
  filter.resize([2, 3]);
  frame(gpu, current => {
    expect(() => filter.encode(current, input, input)).toThrow(/distinct/);
    expect(() => filter.encode(current, input, output)).toThrow(/resize/);
    filter.resize([1, 1]);
    current.pass(input, effect(gpu, prepareShader(`@fragment fn fs_main() -> @location(0) vec4f { return vec4f(1,0,1,1); }`)));
    filter.encode(current, input, output);
  });
  expect(Array.from(await output.color.read({ mipLevel: 0, region: 'all' }))).toEqual([255, 0, 255, 255]);
  filter.dispose();
  filter.dispose();
  expect(() => filter.resize([1, 1])).toThrow(/disposed/);
});

it('returns a vertical tangent for a red x ramp and a stable fallback on flat colour', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  const size = [8, 3] as const;
  const input = target(gpu, { size, format: 'rgba8unorm' });
  const tensor = target(gpu, { size, format: 'rgba16float' });
  const flow = target(gpu, { size, format: 'rgba8unorm' });
  const ramp = effect(gpu, prepareShader(`
    @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
      return vec4f(min(p.x / 4.0, 1.0), 0, 0, 1);
    }`));
  const gradients = effect(gpu, tensorShader, { set: { src: input } });
  const orientation = effect(gpu, orientationShader, { set: { src: tensor } });
  frame(gpu, current => {
    current.pass(input, ramp);
    current.pass(tensor, gradients);
    current.pass(flow, orientation);
  });
  const pixels = await flow.color.read({ mipLevel: 0, region: 'all' });
  expect(Array.from(pixels.slice(8, 12))).toEqual([0, 255, 255, 255]);
  expect(Array.from(pixels.slice(24, 28))).toEqual([255, 0, 0, 255]);
});
