/**
 * What the CPU reader costs a running frame loop, on this machine. Not a test: it prints numbers.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/fft-ocean/demo/readback-cost.ts [seconds-per-run]
 *
 * It uses the demo's frame (`ocean.encode` plus the 256 x 256 grid draw at 1280 x 720) and measures:
 *
 *   1. one raw read, `ocean.texture.color.read(...)` (what the reader does), on an idle GPU and started
 *      right after a frame was submitted; for comparison, one `readFloats(...)` (the library's decode
 *      of the same texture in JavaScript, which the reader no longer uses) on an idle GPU; and one
 *      `heightAt` and one `normalAt` at spread world points with two copies, at a time between them;
 *   2. a loop paced at 60 frames per second running the reader itself (`capture` after each `encode`)
 *      at 0 (no reader), 10 and 30 reads per second: two passes of each, `seconds-per-run` seconds per
 *      run (default 20). For each run, in milliseconds:
 *        - `frame.done`: from the start of the frame to `frame.done` resolving (the GPU queue);
 *        - `render()`: the time the main thread spends inside `frame(gpu, cb)`;
 *        - interval: the time between the starts of consecutive frames (a lost frame shows here).
 *      The first 30 frames of a run are dropped.
 *
 * All times are wall-clock (`performance.now()`), not GPU timestamps. The numbers recorded in
 * `meta.ts` and the README come from this script. `fft-ocean.ts` is bundled the way `render.ts` does.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { draw, frame, init, target } from 'vgpu/node';

const { docsWgslPlugin } = (await import(
  new URL('../../../scripts/esbuild-wgsl-plugin.mjs', import.meta.url).href
)) as { docsWgslPlugin: () => import('esbuild').Plugin };

const WIDTH = 1280;
const HEIGHT = 720;
const GRID = 256;
const EYE: Vec3 = [0, 22, 120];
const FRAME_MS = 1000 / 60;
const DROPPED_FRAMES = 30;
const RATES = [0, 10, 30];
const PASSES = 2;
const SECONDS = Number(process.argv[2] ?? 20);

type Vec3 = [number, number, number];

/** Column-major view-projection for eye (0, 22, 120) looking at the origin, 45 degree vertical fov. */
function viewProjection(aspect: number): Float32Array {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = (a: Vec3): Vec3 => {
    const length = Math.hypot(...a);
    return [a[0] / length, a[1] / length, a[2] / length];
  };
  const zAxis = normalize(sub(EYE, [0, 0, 0]));
  const xAxis = normalize(cross([0, 1, 0], zAxis));
  const yAxis = cross(zAxis, xAxis);
  // prettier-ignore
  const view = [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, EYE), -dot(yAxis, EYE), -dot(zAxis, EYE), 1,
  ];
  const f = 1 / Math.tan((45 * Math.PI) / 180 / 2);
  const near = 0.5;
  const far = 1000;
  // prettier-ignore
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, far / (near - far), -1,
    0, 0, (near * far) / (near - far), 0,
  ];
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += projection[k * 4 + row]! * view[column * 4 + k]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)]!;
}

const median = (values: number[]) => percentile(values, 0.5);
const fixed = (value: number) => value.toFixed(3);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function adapterName(device: GPUDevice): string {
  const info = (device as GPUDevice & { adapterInfo?: Record<string, string> }).adapterInfo;
  if (!info) return 'unknown';
  const parts = [info.vendor, info.architecture, info.device, info.description].filter(Boolean);
  return parts.length ? parts.join(' ') : 'unknown';
}

/** Bundles `fft-ocean.ts` with its `.wgsl` imports and loads it; `vgpu` stays external. */
async function loadFftOcean(): Promise<typeof import('../fft-ocean')> {
  const entry = fileURLToPath(new URL('../fft-ocean.ts', import.meta.url));
  const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cache = path.join(repositoryRoot, 'node_modules', '.cache', 'fft-ocean-demo');
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    external: ['vgpu', 'vgpu/*'],
    plugins: [docsWgslPlugin()],
    logLevel: 'error',
  });
  mkdirSync(cache, { recursive: true });
  const file = path.join(cache, `readback-cost-${process.pid}.mjs`);
  writeFileSync(file, result.outputFiles[0]!.text);
  try {
    return (await import(new URL(`file://${file}`).href)) as typeof import('../fft-ocean');
  } finally {
    rmSync(file, { force: true });
  }
}

const { createFftOcean, createFftOceanReader, fftOceanSurfaceUniform } = await loadFftOcean();
const surfaceEntry = fileURLToPath(new URL('./surface.wgsl', import.meta.url));
const surfaceShader = prepareShader(await resolveShader({ entry: surfaceEntry }), surfaceEntry);

const gpu = await init();
try {
  const output = target(gpu, {
    size: [WIDTH, HEIGHT],
    format: 'rgba8unorm-srgb',
    depth: true,
    clearColor: [0.02, 0.03, 0.05, 1],
    label: 'readback-cost-output',
  });
  const ocean = await createFftOcean(gpu);
  const surface = draw(gpu, {
    shader: surfaceShader,
    vertices: 6 * GRID * GRID,
    cull: 'none',
    label: 'readback-cost-surface',
    set: {
      ocean: fftOceanSurfaceUniform(ocean),
      field: ocean.texture,
      fieldSampler: ocean.sampler,
      scene: { viewProjection: viewProjection(WIDTH / HEIGHT), cameraPosition: EYE, foamThreshold: 1.05 },
    },
  });
  const render = (time: number) =>
    frame(gpu, (current) => {
      ocean.encode(current, time);
      current.pass(output, surface);
    });
  const readRaw = () => ocean.texture.color.read({ mipLevel: 0, region: 'all' });
  const readDecoded = () => ocean.texture.color.readFloats({ mipLevel: 0, region: 'all' });

  console.log(`adapter: ${adapterName(gpu.gpu)}`);
  console.log(`date: ${new Date().toISOString()}`);

  // 1. One read.
  for (let index = 0; index < 10; index++) {
    render(index / 60);
    await gpu.settled();
    await readRaw();
    await readDecoded();
  }
  const idle: number[] = [];
  const idleDecoded: number[] = [];
  for (let index = 0; index < 100; index++) {
    render(index / 60);
    await gpu.settled();
    let start = performance.now();
    await readRaw();
    idle.push(performance.now() - start);
    start = performance.now();
    await readDecoded();
    idleDecoded.push(performance.now() - start);
  }
  const afterSubmit: number[] = [];
  for (let index = 0; index < 100; index++) {
    await gpu.settled();
    const start = performance.now();
    render(index / 60);
    await readRaw();
    afterSubmit.push(performance.now() - start);
  }
  const line = (label: string, values: number[]) =>
    `${label}: median ${fixed(median(values))} ms, p95 ${fixed(percentile(values, 0.95))}, max ${fixed(Math.max(...values))}, n ${values.length}`;
  console.log(line('one raw read, idle GPU', idle));
  console.log(line('a frame submitted, then a raw read at once', afterSubmit));
  console.log(line('for comparison: one readFloats, idle GPU', idleDecoded));

  // One query with two copies and a time between them: a probe reader that has captured the field at t = 1
  // and t = 1.1 answers at t = 1.05 (both copies are sampled and blended, the rest position is solved).
  {
    const probe = createFftOceanReader(ocean, { rate: 10 });
    for (const time of [1, 1.1]) {
      frame(gpu, (encoding) => {
        ocean.encode(encoding, time);
        probe.capture(encoding, time);
      });
      await gpu.settled();
      await sleep(20); // the copy arrives in a later turn
    }
    if (!probe.ready) throw new Error('the probe reader has no copy');
    const batch = 1000;
    const perQuery = (query: (x: number, z: number) => number) => {
      const micros: number[] = [];
      let sink = 0;
      for (let repeat = 0; repeat < 60; repeat++) {
        const start = performance.now();
        for (let index = 0; index < batch; index++) {
          sink += query(((index * 7919) % 600) - 300, ((index * 104729) % 600) - 300);
        }
        micros.push(((performance.now() - start) * 1000) / batch);
      }
      return { micros: micros.slice(10), sink };
    };
    const height = perQuery((x, z) => probe.heightAt(x, z, 1.05));
    const normal = perQuery((x, z) => probe.normalAt(x, z, 1.05)[1]);
    const micro = (values: number[]) => `median ${median(values).toFixed(2)} us, p95 ${percentile(values, 0.95).toFixed(2)}, max ${Math.max(...values).toFixed(2)}`;
    console.log(`one heightAt, two copies, t between them (batches of ${batch}, sink ${height.sink.toFixed(1)}): ${micro(height.micros)}`);
    console.log(`one normalAt, two copies, t between them (batches of ${batch}, sink ${normal.sink.toFixed(1)}): ${micro(normal.micros)}`);
    probe.dispose();
  }

  // 2. The loop, paced at 60 frames per second, with reads at a given rate.
  async function run(rate: number) {
    const frames = Math.round(SECONDS * 60);
    const done: number[] = [];
    const main: number[] = [];
    const interval: number[] = [];
    const latency: number[] = [];
    const readsStarted = { count: 0 };
    const reader = rate > 0 ? createFftOceanReader(ocean, { rate }) : undefined;
    const color = ocean.texture.color;
    const rawRead = color.read.bind(color);
    const pending: Promise<unknown>[] = [];
    color.read = (...args) => {
      readsStarted.count++;
      const readStart = performance.now();
      const result = rawRead(...args);
      pending.push(result.then(() => latency.push(performance.now() - readStart)));
      return result;
    };
    const origin = performance.now();
    let last = origin;
    for (let index = 0; index < frames; index++) {
      const wait = origin + index * FRAME_MS - performance.now();
      if (wait > 0) await sleep(wait);
      const start = performance.now();
      interval.push(start - last);
      last = start;
      const time = index / 60;
      const current = frame(gpu, (encoding) => {
        ocean.encode(encoding, time);
        reader?.capture(encoding, time);
        encoding.pass(output, surface);
      });
      main.push(performance.now() - start);
      void current.done.then(() => done.push(performance.now() - start));
    }
    await gpu.settled();
    await sleep(20);
    await Promise.all(pending);
    color.read = rawRead;
    reader?.dispose();
    return { done, main, interval, latency, started: readsStarted.count };
  }

  const kept = (values: number[]) => values.slice(DROPPED_FRAMES);
  const summary = (values: number[]) =>
    `median ${fixed(median(kept(values)))} p95 ${fixed(percentile(kept(values), 0.95))} p99 ${fixed(percentile(kept(values), 0.99))} max ${fixed(Math.max(...kept(values)))}`;
  for (let pass = 1; pass <= PASSES; pass++) {
    for (const rate of RATES) {
      await run(0); // let the GPU settle between runs
      const result = await run(rate);
      console.log(
        `pass ${pass}, ${String(rate).padStart(2)} reads/s (${SECONDS} s, ${result.started} reads)\n` +
          `  frame.done ms: ${summary(result.done)}\n` +
          `  render()   ms: ${summary(result.main)}\n` +
          `  interval   ms: ${summary(result.interval)}` +
          (result.latency.length ? `\n  read latency ms: median ${fixed(median(result.latency))} p95 ${fixed(percentile(result.latency, 0.95))}` : ''),
      );
    }
  }
  ocean.dispose();
} finally {
  gpu.dispose();
}
