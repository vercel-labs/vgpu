/**
 * Single mutations on Metal, 2026-12-16 | absolute error in grey bytes
 * Reverse DoG subtraction             | 103.88 at (0,0), limit 3
 * Halve threshold slope               |  73.88 at (0,0), limit 3
 * Sample parallel to the tangent      |  30.88 at (0,0), limit 3
 * Keep the initial direction          |   6.42 at bend, limit 1
 * Ignore eigenvector sign changes     |  12.42 at bend, limit 1
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { effect, frame, init, sampler, target } from 'vgpu/node';
import flowShader from './passes/flow.wgsl';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createFlowXdogLines } from './flow-xdog-lines';
import { xdogSharpen, xdogThreshold } from './reference';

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

function blur(sigma: number, sample: (offset: number) => number) {
  let sum = 0;
  let mass = 0;
  for (let i = 1 - Math.ceil(2 * sigma); i < 2 * sigma; i++) {
    const w = Math.exp(-0.5 * (i / sigma) ** 2);
    sum += w * sample(i);
    mass += w;
  }
  return sum / mass;
}

it('matches independent normal and tangent convolutions through a colour step and clamped borders', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  // Orthogonal colour gradients: red always dominates, so the minor axis is vertical.
  // Only red survives the difference; only green changes along a streamline.
  const size = [17, 11] as const;
  const input = target(gpu, { size, format: 'rgba8unorm' });
  const output = target(gpu, { size, format: 'rgba8unorm' });
  const scene = effect(gpu, prepareShader(`
    @fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
      let q = vec2i(pos.xy);
      return vec4f(f32(9*q.x + select(0, 95, q.x >= 8)), select(111.0, 119.0, q.y == 5), 80, 153) / 255.0;
    }`));
  const lines = createFlowXdogLines(gpu);
  for (const options of [
    { sigma: 1.4, k: 1.6, p: 20, flowSigma: 3, epsilon: 0.45, phi: 8 },
    { sigma: 1, k: 2, p: 3, flowSigma: 1, epsilon: 0.55, phi: 4 },
  ]) {
    if (options.p === 3) lines.set(options);
    frame(gpu, f => {
      f.pass(input, scene);
      lines.encode(f, input, output);
    });
    const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
    const { sigma, k, p, flowSigma, epsilon, phi } = options;
    for (let y = 0; y < size[1]; y++) {
      const green = blur(flowSigma, j => y + j === 5 ? 119 : 111);
      for (let x = 0; x < size[0]; x++) {
        const red = (i: number) => {
          const col = Math.max(0, Math.min(16, x + i));
          return 9 * col + (col >= 8 ? 95 : 0);
        };
        const r = xdogSharpen(blur(sigma, red), blur(sigma * k, red), p);
        const value = (0.2126 * r + 0.7152 * green + 0.0722 * 80) / 255;
        const expected = 255 * xdogThreshold(value, epsilon, phi);
        const offset = 4 * (y * size[0] + x);
        const grey = pixels[offset]!;
        expect(Math.abs(grey - expected), `${x},${y}`).toBeLessThan(3);
        expect([...pixels.slice(offset + 1, offset + 4)]).toEqual([grey, grey, 153]);
      }
    }
  }
  lines.dispose();
});

it('rejects invalid parameters and stale sizes, then renders after resize', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  const lines = createFlowXdogLines(gpu);
  expect(() => lines.set({ sigma: NaN })).toThrow(/sigma/);
  expect(() => lines.set({ k: 0.5 })).toThrow(/k/);
  const input = target(gpu, { size: [1, 1], format: 'rgba8unorm' });
  const output = target(gpu, { size: [1, 1], format: 'rgba8unorm' });
  lines.resize([3, 2]);
  frame(gpu, f => {
    expect(() => lines.encode(f, input, input)).toThrow(/distinct/);
    expect(() => lines.encode(f, input, output)).toThrow(/resize/);
    lines.resize(input.size);
    f.pass(input, effect(gpu, prepareShader('@fragment fn fs_main() -> @location(0) vec4f { return vec4f(0,1,0,1); }')));
    lines.encode(f, input, output);
  });
  expect([...await output.color.read({ mipLevel: 0, region: 'all' })]).toEqual([255, 255, 255, 255]);
  lines.dispose();
  lines.dispose();
  expect(() => lines.set({})).toThrow(/disposed/);
});

it('follows a bend across a reversed eigenvector instead of retracing the path', async ctx => {
  if (!gpu) ctx.skip(String(unavailable));
  const size = [9, 9] as const;
  const src = target(gpu, { size, format: 'rgba16float' });
  const flow = target(gpu, { size, format: 'rgba16float' });
  const output = target(gpu, { size, format: 'rgba8unorm' });
  const field = effect(gpu, prepareShader(`
    @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
      return select(vec4f(1,0,0,1), vec4f(-0.6,-0.8,0,1), p.x > 5.0);
    }`));
  const ramp = effect(gpu, prepareShader(`
    @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
      return vec4f((p.y - 0.5) / 8.0);
    }`));
  const linearSampler = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  const smooth = effect(gpu, flowShader, { set: { src, flow, linearSampler, params: { sigma: 2 } } });
  frame(gpu, f => {
    f.pass(src, ramp);
    f.pass(flow, field);
    f.pass(output, smooth);
  });
  const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
  const expected = blur(2, i => (4 + 0.8 * Math.max(0, i - 1)) / 8);
  expect(Math.abs(pixels[4 * 40]! - 255 * expected)).toBeLessThan(1);
});
