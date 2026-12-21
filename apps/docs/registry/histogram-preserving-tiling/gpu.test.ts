import { effect, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { pcgHash2dCpu } from '../pcg-hash/pcg-hash';
import { tilingPrepare, tilingSample } from './histogram-preserving-tiling';
import { createHistogramPreservingTiling } from './histogram-preserving-tiling';
import { stone } from './demo/stone';
import shader from './probe.wgsl';

function measure(values: Float32Array, reference: Float32Array, width = 1600, period = 32) {
  const bins = new Float64Array(256);
  let sum = 0;
  let squares = 0;
  let lag = 0;
  for (let i = 0; i < values.length; i++) {
    const x = values[i]!;
    bins[Math.round(x * 255)]!++;
    bins[Math.round(reference[i]! * 255)]!--;
    sum += x;
    squares += x * x;
    lag += x * values[(i % width) + period < width ? i + period : i + period - width]!;
  }
  let cdf = 0;
  let distance = 0;
  for (const count of bins) {
    cdf += count;
    distance += Math.abs(cdf);
  }
  const n = values.length;
  const variance = squares / n - (sum / n) ** 2;
  return { w1: distance / (255 * n), sigma: Math.sqrt(variance), correlation: (lag / n - (sum / n) ** 2) / variance };
}

it('matches CPU samples and preserves contrast without one-tile correlation over 50 × 8 tiles', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const bytes = stone(32);
    const input = tilingPrepare(bytes, 32, 32);
    const output = target(gpu, { size: [1600, 256], format: 'rgba32float' });
    const { dispose, ...bindings } = createHistogramPreservingTiling(gpu, bytes, 32, 32);
    effect(gpu, shader, { set: bindings }).draw({ target: output });
    const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
    dispose();
    const actual = data.filter((_, i) => i % 4 === 0);
    const plain = new Float32Array(actual.length);
    const linear = new Float32Array(actual.length);
    let error = 0;
    for (let i = 0; i < actual.length; i++) {
      const x = i % 1600;
      const y = Math.floor(i / 1600);
      const uv = [(x + 0.5) / 32 - 25, (y + 0.5) / 32 - 4] as const;
      if (i % 37 === 0) error += Math.abs(tilingSample(input, 32, uv) - actual[i]!);
      const v = 4 * uv[1] / Math.sqrt(3);
      const u = 2 * uv[0] - v / 2;
      const a = Math.floor(u);
      const b = Math.floor(v);
      const s = u - a;
      const t = v - b;
      function at(j: number, k: number) {
        const [dx, dy] = pcgHash2dCpu([j >>> 0, k >>> 0]);
        return bytes[((x + dx) % 32) + 32 * ((y + dy) % 32)]! / 255;
      }
      plain[i] = bytes[x % 32 + 32 * (y % 32)]! / 255;
      linear[i] = s + t <= 1 ? (1 - s - t) * at(a, b) + s * at(a + 1, b) + t * at(a, b + 1)
        : (s + t - 1) * at(a + 1, b + 1) + (1 - t) * at(a + 1, b) + (1 - s) * at(a, b + 1);
    }
    const result = measure(actual, plain);
    const repeated = measure(plain, plain);
    const washed = measure(linear, plain);
    const mae = error / Math.ceil(actual.length / 37);
    process.stdout.write(JSON.stringify({ result, repeated, washed, mae }) + '\n');
    expect(mae).toBeLessThan(0.001);
    expect(result.w1).toBeLessThan(washed.w1 / 3);
    expect(Math.abs(result.correlation)).toBeLessThan(0.1);
    expect(result.sigma / repeated.sigma).toBeCloseTo(1, 1);
  } finally {
    gpu.dispose();
  }
});

it('crosses lattice boundaries smoothly and measures subtexel loss on stone and sparse cracks', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const cracks = Uint8Array.from({ length: 4096 }, (_, i) => pcgHash2dCpu([i, 919])[0] / 2 ** 32 < 0.05 ? 230 : 25);
    for (const bytes of [stone(64), cracks]) {
      const { dispose, ...bindings } = createHistogramPreservingTiling(gpu, bytes, 64, 64);
      const input = tilingPrepare(bytes, 64, 64);
      const output = target(gpu, { size: [1024, 64], format: 'rgba32float' });
      effect(gpu, shader, { set: bindings }).draw({ target: output });
      const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      const gpuValues = data.filter((_, i) => i % 4 === 1);
      const plain = new Float32Array(gpuValues.length);
      const source = new Float32Array(gpuValues.length);
      let mae = 0;
      let seam = 0;
      for (let i = 0; i < gpuValues.length; i++) {
        const x = i % 1024;
        const y = Math.floor(i / 1024);
        const raw = (a: number, b: number) => bytes[(a % 64) + (b % 64) * 64]! / 255;
        source[i] = raw(x, y);
        plain[i] = 0.375 * (raw(x, y) + raw(x + 1, y)) + 0.125 * (raw(x, y + 1) + raw(x + 1, y + 1));
        if (i % 11 === 0) mae += Math.abs(gpuValues[i]! - tilingSample(input, 64, [(x + 1) / 64, (y + 0.75) / 64]));
        if (x > 0) seam = Math.max(seam, Math.abs(data[i * 4 + 2]! - data[(i - 1) * 4 + 2]!));
      }
      const result = measure(gpuValues, source, 1024, 64);
      const repeated = measure(plain, source, 1024, 64);
      const sigma = measure(source, source, 1024, 64).sigma;
      mae /= Math.ceil(gpuValues.length / 11);
      process.stdout.write(JSON.stringify({ sigma, result, repeated, mae, seam }) + '\n');
      expect(mae).toBeLessThan(0.005);
      if (bytes !== cracks) {
        expect(seam).toBeLessThan(0.035);
        expect(result.sigma).toBeGreaterThan(0.85 * sigma);
      } else {
        expect(result.sigma).toBeLessThan(repeated.sigma);
      }
      dispose();
    }
  } finally {
    gpu.dispose();
  }
});
