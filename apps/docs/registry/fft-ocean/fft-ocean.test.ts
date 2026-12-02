import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, frame, getMockGPUDeviceInstrumentation, init, target } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The util imports `frame`, `frameLoop`, `compute`, `effect` and `storage` from 'vgpu'. Wrap them so
// the tests can prove what it does with them: it never calls `frame()` or `frameLoop()` (the
// experience owns the frame), never calls a standalone `dispatch()` or `draw()` (those submit on
// their own), and releases every buffer it creates. (The tests import from 'vgpu/mock', a separate
// module id, so their own frames are not counted.)
//
// The wrapper also records every kernel and effect with its label and the bindings it was given
// (at creation and through `set`), so the tests can tell what each dispatch and pass receives.
const spies = vi.hoisted(() => ({
  frame: vi.fn(),
  frameLoop: vi.fn(),
  dispatch: vi.fn(),
  draw: vi.fn(),
  records: new WeakMap<object, { label: string; bindings: Record<string, unknown> }>(),
  buffers: [] as { destroyed: boolean; bytes: number }[],
  targets: [] as { destroyed: boolean }[],
}));

vi.mock('vgpu', async (importOriginal) => {
  const original = await importOriginal<typeof import('vgpu')>();
  spies.frame.mockImplementation(original.frame as (...args: unknown[]) => unknown);
  spies.frameLoop.mockImplementation(original.frameLoop as (...args: unknown[]) => unknown);
  const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
  const merge = (into: Record<string, unknown>, values: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(values)) {
      const existing = into[key];
      into[key] = isPlain(value) && isPlain(existing) ? { ...existing, ...value } : value;
    }
  };
  /** Records label and bindings; counts the standalone submit methods. */
  const track = <T extends { set(values: never): unknown }>(created: T, label: string, set: unknown, standalone: string): T => {
    const record = { label, bindings: {} as Record<string, unknown> };
    merge(record.bindings, (set ?? {}) as Record<string, unknown>);
    spies.records.set(created, record);
    const originalSet = created.set.bind(created) as (values: unknown) => unknown;
    (created as { set: unknown }).set = (values: unknown) => {
      merge(record.bindings, values as Record<string, unknown>);
      return originalSet(values);
    };
    const target = created as unknown as Record<string, (...args: unknown[]) => unknown>;
    const originalStandalone = target[standalone]!.bind(created);
    target[standalone] = (...args: unknown[]) => {
      (standalone === 'dispatch' ? spies.dispatch : spies.draw)(...args);
      return originalStandalone(...args);
    };
    return created;
  };
  const recordingCompute: typeof original.compute = (gpu, shader, opts) =>
    track(original.compute(gpu, shader, opts), opts?.label ?? '', opts?.set, 'dispatch');
  const recordingEffect: typeof original.effect = (gpu, shader, opts) =>
    track(original.effect(gpu, shader, opts), opts?.label ?? '', opts?.set, 'draw');
  const recordingStorage: typeof original.storage = (gpu, bytes, access) => {
    const created = original.storage(gpu, bytes, access);
    const entry = { destroyed: false, bytes };
    spies.buffers.push(entry);
    const destroy = (created as unknown as { destroy(): void }).destroy.bind(created);
    (created as unknown as { destroy(): void }).destroy = () => {
      entry.destroyed = true;
      destroy();
    };
    return created;
  };
  const recordingTarget: typeof original.target = (gpu, opts) => {
    const created = original.target(gpu, opts);
    const entry = { destroyed: false };
    spies.targets.push(entry);
    for (const texture of created.colors) texture.onDestroy(() => void (entry.destroyed = true));
    return created;
  };
  return {
    ...original,
    target: recordingTarget,
    compute: recordingCompute,
    effect: recordingEffect,
    storage: recordingStorage,
    frame: spies.frame,
    frameLoop: spies.frameLoop,
  };
});

import { createFftOcean, createFftOceanReader, fftOceanSurfaceUniform, halfToFloat, type FftOcean, type FftOceanReader } from './fft-ocean';

type Gpu = Awaited<ReturnType<typeof init>>;

interface RecordedDispatch {
  label: string;
  workgroups: [number, number, number];
  /** The bindings of the kernel at the moment of the dispatch. */
  bindings: Record<string, unknown>;
}

type RecordedPass =
  | { kind: 'compute'; label: string; dispatches: RecordedDispatch[] }
  | { kind: 'render'; target: Target; label: string; bindings: Record<string, unknown> };

/** Copies plain objects (uniform values), keeps every other value (a buffer, a target) by identity. */
function snapshot(bindings: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(bindings)) {
    const plain = typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
    copy[key] = plain ? structuredClone(value) : value;
  }
  return copy;
}

/** A frame that records the passes it is asked to open instead of encoding them. */
function recordingFrame(): { frame: Frame; passes: RecordedPass[] } {
  const passes: RecordedPass[] = [];
  const recorder = {
    computePass(first: unknown, second?: unknown) {
      const options = (typeof first === 'function' ? {} : first) as { label?: string };
      const body = (typeof first === 'function' ? first : second) as (pass: unknown) => void;
      const pass: RecordedPass = { kind: 'compute', label: options.label ?? '', dispatches: [] };
      passes.push(pass);
      body({
        dispatch(kernel: object, x: number, y = 1, z = 1) {
          const record = spies.records.get(kernel);
          pass.dispatches.push({
            label: record?.label ?? '',
            workgroups: [x, y, z],
            bindings: snapshot(record?.bindings ?? {}),
          });
        },
      });
    },
    pass(first: Target | { target: Target }, body: object) {
      const record = spies.records.get(body);
      passes.push({
        kind: 'render',
        target: 'target' in first ? first.target : first,
        label: record?.label ?? '',
        bindings: snapshot(record?.bindings ?? {}),
      });
    },
  };
  return { frame: recorder as unknown as Frame, passes };
}

const KERNELS = ['fft-ocean-init', 'fft-ocean-update', 'fft-ocean-rows', 'fft-ocean-columns'];
const PIPELINE = ['fft-ocean-update', 'fft-ocean-rows', 'fft-ocean-columns'];

const labels = (pass: RecordedPass) => (pass.kind === 'compute' ? pass.dispatches.map((d) => d.label) : []);
const sim = (dispatch: RecordedDispatch) =>
  dispatch.bindings.sim as { windDir: number[]; windSpeed: number; amplitude: number; patchSize: number; time: number };

/** Encodes once into a recording frame. */
function encodeOnce(ocean: FftOcean, time: number): RecordedPass[] {
  const { frame: recorder, passes } = recordingFrame();
  ocean.encode(recorder, time);
  return passes;
}

let gpu: Gpu;

beforeEach(async () => {
  gpu = await init();
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
  spies.dispatch.mockClear();
  spies.draw.mockClear();
  spies.buffers.length = 0;
  spies.targets.length = 0;
});

afterEach(() => {
  gpu.dispose();
});

describe('createFftOcean: construction', () => {
  it('is async, and the compute pipelines are compiled when it resolves', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const pending = createFftOcean(gpu);
    expect(pending).toBeInstanceOf(Promise);
    const ocean = await pending;
    // One pipeline per kernel, created while the factory was waiting, not on the first dispatch.
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(4);
    const before = instrumentation?.calls.createComputePipeline;
    // In a real frame, which does reach the device: no pipeline is created by the first encode.
    frame(gpu, (current) => ocean.encode(current, 1));
    expect(instrumentation?.calls.createComputePipeline).toBe(before);
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(4);
    ocean.dispose();
  });

  it('exposes a 256 x 256 rgba16float texture, a linear repeating sampler and the patch size', async () => {
    const ocean = await createFftOcean(gpu);
    expect(ocean.resolution).toBe(256);
    expect([...ocean.texture.size]).toEqual([256, 256]);
    expect(ocean.texture.format).toBe('rgba16float');
    expect(ocean.sampler).toBeDefined();
    expect(ocean.patchSize).toBe(265);
    ocean.dispose();
  });

  it('allocates the storage buffers of the contract: 2 x 1 MiB (h0, displacement) and 6 x 512 KiB', async () => {
    const ocean = await createFftOcean(gpu);
    const sizes = spies.buffers.map((buffer) => buffer.bytes).sort((a, b) => a - b);
    expect(sizes).toEqual([...Array(6).fill(256 * 256 * 8), ...Array(2).fill(256 * 256 * 16)]);
    ocean.dispose();
  });

  it('rejects options that cannot work, before creating anything', async () => {
    await expect(createFftOcean(gpu, { windSpeed: 0 })).rejects.toThrow(/windSpeed/);
    await expect(createFftOcean(gpu, { windSpeed: Number.NaN })).rejects.toThrow(/windSpeed/);
    await expect(createFftOcean(gpu, { amplitude: -1 })).rejects.toThrow(/amplitude/);
    await expect(createFftOcean(gpu, { patchSize: 0 })).rejects.toThrow(/patchSize/);
    await expect(createFftOcean(gpu, { windDirection: [0, 0] })).rejects.toThrow(/windDirection/);
    expect(spies.buffers).toHaveLength(0);
  });
});

describe('encode', () => {
  it('encodes one compute pass (init, update, rows, columns) and then one render pass into the texture', async () => {
    const ocean = await createFftOcean(gpu);
    const passes = encodeOnce(ocean, 2.5);
    expect(passes.map((pass) => pass.kind)).toEqual(['compute', 'render']);
    const [computePass, bakePass] = passes as [Extract<RecordedPass, { kind: 'compute' }>, Extract<RecordedPass, { kind: 'render' }>];
    expect(labels(computePass)).toEqual(KERNELS);
    // Workgroups: 8 x 8 threads over 256 x 256 cells for the spectrum; one workgroup per row or column.
    expect(computePass.dispatches.map((d) => d.workgroups)).toEqual([
      [32, 32, 1],
      [32, 32, 1],
      [256, 1, 1],
      [256, 1, 1],
    ]);
    expect(bakePass.label).toBe('fft-ocean-bake');
    expect(bakePass.target).toBe(ocean.texture);
    ocean.dispose();
  });

  it('wires the buffers as a chain: h0, spectrum, rows, columns, bake, each stage reading what the one before wrote', async () => {
    const ocean = await createFftOcean(gpu);
    const [computePass, bakePass] = encodeOnce(ocean, 1) as [Extract<RecordedPass, { kind: 'compute' }>, Extract<RecordedPass, { kind: 'render' }>];
    const [init, update, rows, columns] = computePass.dispatches.map((d) => d.bindings) as Record<string, unknown>[] as [
      Record<string, unknown>,
      Record<string, unknown>,
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(Object.keys(init).sort()).toEqual(['h0', 'sim']);
    expect(Object.keys(update).sort()).toEqual(['h0', 'sim', 'specX', 'specY', 'specZ']);
    expect(Object.keys(rows).sort()).toEqual(['inX', 'inY', 'inZ', 'outX', 'outY', 'outZ']);
    expect(Object.keys(columns).sort()).toEqual(['disp', 'inX', 'inY', 'inZ']);
    expect(Object.keys(bakePass.bindings)).toEqual(['disp']);
    // The initial spectrum is written by init and read by update.
    expect(init.h0).toBe(update.h0);
    // Update writes the three spectra, the row pass reads them and writes three scratch buffers,
    // the column pass reads those and writes the displacement, and the bake reads that.
    // By identity, one element at a time: a swap of X, Y and Z must not pass.
    expect(rows.inX).toBe(update.specX);
    expect(rows.inY).toBe(update.specY);
    expect(rows.inZ).toBe(update.specZ);
    expect(columns.inX).toBe(rows.outX);
    expect(columns.inY).toBe(rows.outY);
    expect(columns.inZ).toBe(rows.outZ);
    expect(bakePass.bindings.disp).toBe(columns.disp);
    // All of them are distinct buffers: a kernel never reads and writes the same one.
    const all = [init.h0, update.specX, update.specY, update.specZ, rows.outX, rows.outY, rows.outZ, columns.disp];
    expect(new Set(all).size).toBe(8);
    ocean.dispose();
  });

  it('passes the time of each call to the spectrum update, and the parameters to both spectrum kernels', async () => {
    const ocean = await createFftOcean(gpu, { windSpeed: 17, amplitude: 2.5, patchSize: 120, windDirection: [0, 3] });
    const [first] = encodeOnce(ocean, 7.3) as [Extract<RecordedPass, { kind: 'compute' }>];
    const [init, update] = first.dispatches;
    for (const dispatch of [init!, update!]) {
      expect(sim(dispatch)).toMatchObject({ windSpeed: 17, amplitude: 2.5, patchSize: 120 });
      // Normalized and negated: `windDirection` is where the waves travel, the spectrum is given the opposite.
      expect(sim(dispatch).windDir[0]).toBeCloseTo(0, 12);
      expect(sim(dispatch).windDir[1]).toBeCloseTo(-1, 12);
    }
    expect(sim(update!).time).toBe(7.3);
    const [second] = encodeOnce(ocean, 0.5) as [Extract<RecordedPass, { kind: 'compute' }>];
    expect(sim(second.dispatches[0]!).time).toBe(0.5); // update only: init was not repeated
    expect(labels(second)).toEqual(PIPELINE);
    ocean.dispose();
  });

  it('defaults to wind 24 m/s at 18 degrees, amplitude 4, patch 265 m', async () => {
    const ocean = await createFftOcean(gpu);
    const [first] = encodeOnce(ocean, 0) as [Extract<RecordedPass, { kind: 'compute' }>];
    const parameters = sim(first.dispatches[0]!);
    expect(parameters.windSpeed).toBe(24);
    expect(parameters.amplitude).toBe(4);
    expect(parameters.patchSize).toBe(265);
    expect(parameters.windDir[0]).toBeCloseTo(-Math.cos((18 * Math.PI) / 180), 12);
    expect(parameters.windDir[1]).toBeCloseTo(-Math.sin((18 * Math.PI) / 180), 12);
    ocean.dispose();
  });

  it('builds the initial spectrum on the first encode only', async () => {
    const ocean = await createFftOcean(gpu);
    expect(labels(encodeOnce(ocean, 0)[0]!)).toEqual(KERNELS);
    expect(labels(encodeOnce(ocean, 0)[0]!)).toEqual(PIPELINE);
    expect(labels(encodeOnce(ocean, 3)[0]!)).toEqual(PIPELINE);
    ocean.dispose();
  });

  it('rebuilds the initial spectrum at the next encode after a wind, amplitude or patch change, once', async () => {
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    const changes = [
      { windSpeed: 30 },
      { windDirection: [1, 0] as const },
      { amplitude: 6 },
      { patchSize: 300 },
    ];
    for (const change of changes) {
      ocean.set(change);
      const passes = encodeOnce(ocean, 1);
      expect(labels(passes[0]!), JSON.stringify(change)).toEqual(KERNELS);
      const [first] = passes as [Extract<RecordedPass, { kind: 'compute' }>];
      const [key, value] = Object.entries(change)[0]!;
      const seen = sim(first.dispatches[0]!) as unknown as Record<string, unknown>;
      if (key === 'windDirection') expect(seen.windDir).toEqual([-1, 0]);
      else expect(seen[key]).toBe(value);
      expect(labels(encodeOnce(ocean, 2)[0]!)).toEqual(PIPELINE);
    }
    ocean.dispose();
  });

  it('does not rebuild when set receives the values it already has, or nothing', async () => {
    const ocean = await createFftOcean(gpu, { windSpeed: 24, patchSize: 265 });
    encodeOnce(ocean, 0);
    ocean.set({});
    ocean.set({ windSpeed: 24, patchSize: 265, amplitude: 4 });
    expect(labels(encodeOnce(ocean, 1)[0]!)).toEqual(PIPELINE);
    ocean.dispose();
  });

  it('applies several changes made before one encode with a single rebuild', async () => {
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    ocean.set({ windSpeed: 10 });
    ocean.set({ windSpeed: 12, amplitude: 1 });
    const [first] = encodeOnce(ocean, 1) as [Extract<RecordedPass, { kind: 'compute' }>];
    expect(first.dispatches.filter((d) => d.label === 'fft-ocean-init')).toHaveLength(1);
    expect(sim(first.dispatches[0]!)).toMatchObject({ windSpeed: 12, amplitude: 1 });
    ocean.dispose();
  });

  it('reports the new patch size through `patchSize` and the surface uniform', async () => {
    const ocean = await createFftOcean(gpu);
    expect(fftOceanSurfaceUniform(ocean)).toEqual({ patchSize: 265, heightScale: 34, choppyScale: 14, _pad: 0 });
    ocean.set({ patchSize: 90 });
    expect(ocean.patchSize).toBe(90);
    expect(fftOceanSurfaceUniform(ocean, { height: 2, choppy: 0.5 })).toEqual({ patchSize: 90, heightScale: 2, choppyScale: 0.5, _pad: 0 });
    expect(fftOceanSurfaceUniform(ocean, { height: 0 }).heightScale).toBe(0);
    ocean.dispose();
  });

  it('rejects bad values in set without changing anything', async () => {
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    expect(() => ocean.set({ windSpeed: -1 })).toThrow(/windSpeed/);
    expect(() => ocean.set({ windSpeed: 30, amplitude: Number.NaN })).toThrow(/amplitude/);
    expect(() => ocean.set({ patchSize: 0 })).toThrow(/patchSize/);
    expect(() => ocean.set({ windDirection: [0, 0] })).toThrow(/windDirection/);
    // Nothing was applied: no rebuild is due, and the speed is the old one.
    expect(labels(encodeOnce(ocean, 1)[0]!)).toEqual(PIPELINE);
    expect(sim((encodeOnce(ocean, 1)[0] as Extract<RecordedPass, { kind: 'compute' }>).dispatches[0]!).windSpeed).toBe(24);
    expect(() => encodeOnce(ocean, Number.NaN)).toThrow(/time/);
    ocean.dispose();
  });

  it('never calls frame() or frameLoop(), standalone dispatch() or draw(), and never advances the clock', async () => {
    const ocean = await createFftOcean(gpu);
    const framesBefore = clock(gpu).frameCount;
    encodeOnce(ocean, 0);
    ocean.set({ windSpeed: 12 });
    encodeOnce(ocean, 1);
    ocean.dispose();
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    expect(clock(gpu).frameCount).toBe(framesBefore);
  });

  it('inside a real frame: one command encoder, one compute pass, one render pass, one submit', async () => {
    const ocean = await createFftOcean(gpu);
    const device = gpu.gpu;
    const counts = { compute: 0, render: 0, dispatches: 0 };
    const createEncoder = device.createCommandEncoder.bind(device);
    const encoderSpy = vi.spyOn(device, 'createCommandEncoder').mockImplementation((descriptor) => {
      const encoder = createEncoder(descriptor);
      const beginCompute = encoder.beginComputePass.bind(encoder);
      encoder.beginComputePass = (options) => {
        counts.compute++;
        const pass = beginCompute(options);
        const dispatch = pass.dispatchWorkgroups.bind(pass);
        pass.dispatchWorkgroups = (...args) => {
          counts.dispatches++;
          return dispatch(...args);
        };
        return pass;
      };
      const beginRender = encoder.beginRenderPass.bind(encoder);
      encoder.beginRenderPass = (options) => {
        counts.render++;
        return beginRender(options);
      };
      return encoder;
    });
    const submit = vi.spyOn(device.queue, 'submit');
    frame(gpu, (current) => {
      ocean.encode(current, 1);
      expect(submit).not.toHaveBeenCalled();
    });
    expect(encoderSpy).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({ compute: 1, render: 1, dispatches: 4 });
    expect(submit).toHaveBeenCalledTimes(1);

    // A later frame: the initial spectrum is not rebuilt, so one dispatch fewer.
    counts.compute = counts.render = counts.dispatches = 0;
    frame(gpu, (current) => ocean.encode(current, 2));
    expect(counts).toEqual({ compute: 1, render: 1, dispatches: 3 });
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    ocean.dispose();
  });

  it('can be encoded twice into one frame for two times; the later one is what `texture` holds', async () => {
    const ocean = await createFftOcean(gpu);
    const { frame: recorder, passes } = recordingFrame();
    ocean.encode(recorder, 1);
    ocean.encode(recorder, 2);
    expect(passes.map((pass) => pass.kind)).toEqual(['compute', 'render', 'compute', 'render']);
    expect(labels(passes[0]!)).toEqual(KERNELS);
    expect(labels(passes[2]!)).toEqual(PIPELINE);
    expect(sim((passes[2] as Extract<RecordedPass, { kind: 'compute' }>).dispatches[0]!).time).toBe(2);
    ocean.dispose();
  });
});

describe('dispose', () => {
  it('releases every buffer and the target, and a second dispose is harmless', async () => {
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    const field = ocean.texture;
    const destroyedTextures: boolean[] = [];
    for (const texture of field.colors) {
      const index = destroyedTextures.push(false) - 1;
      texture.onDestroy(() => {
        destroyedTextures[index] = true;
      });
    }
    expect(spies.buffers).toHaveLength(8);
    expect(spies.buffers.some((buffer) => buffer.destroyed)).toBe(false);
    expect(destroyedTextures.some(Boolean)).toBe(false);

    ocean.dispose();
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
    expect(destroyedTextures).toHaveLength(1);
    expect(destroyedTextures.every(Boolean)).toBe(true);
    expect(() => ocean.dispose()).not.toThrow();
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
  });

  it('refuses further use with a clear error', async () => {
    const ocean = await createFftOcean(gpu);
    ocean.dispose();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => ocean.encode(recorder, 0)).toThrow(/dispose/);
    expect(() => ocean.set({ windSpeed: 10 })).toThrow(/dispose/);
    expect(() => ocean.texture).toThrow(/dispose/);
    expect(passes).toHaveLength(0);
  });

  it('releases everything it made when a compile fails, and rejects', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    expect(instrumentation).toBeDefined();
    const failing = vi.spyOn(gpu.gpu, 'createComputePipelineAsync').mockRejectedValue(new Error('compile failed'));
    await expect(createFftOcean(gpu)).rejects.toThrow();
    failing.mockRestore();
    expect(spies.buffers.length).toBe(8);
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
    // The 256 x 256 field target it made is destroyed too.
    expect(spies.targets).toHaveLength(1);
    expect(spies.targets[0]!.destroyed).toBe(true);
  });

  it('does not touch a target the experience owns', async () => {
    const mine = target(gpu, { size: [256, 256], format: 'rgba16float' });
    let destroyed = false;
    mine.color.onDestroy(() => {
      destroyed = true;
    });
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    ocean.dispose();
    expect(destroyed).toBe(false);
  });
});

describe('createFftOceanReader', () => {
  const N = 256;

  /** A frame whose `done` the test settles by hand. */
  function fakeFrame(): { frame: Frame; finish: () => void } {
    let finish!: () => void;
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    return { frame: { done } as unknown as Frame, finish };
  }
  const finishedFrame = (): Frame => ({ done: Promise.resolve() }) as unknown as Frame;

  /** Lets promise callbacks and timers that are already due run. */
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  const single = new Float32Array(1);
  const singleBits = new Uint32Array(single.buffer);
  /** The binary16 pattern nearest to `value` (ties to even for normal numbers; the tests do not need more). */
  function toHalfBits(value: number): number {
    single[0] = value;
    const bits = singleBits[0]!;
    const sign = (bits >>> 16) & 0x8000;
    const exponent = ((bits >>> 23) & 0xff) - 127 + 15;
    if (value === 0) return sign;
    if (exponent <= 0) return sign | Math.round(Math.abs(value) / 2 ** -24); // subnormal
    if (exponent >= 31) throw new Error(`${value} does not fit a half float`);
    const mantissa = bits & 0x7fffff;
    let half = sign | (exponent << 10) | (mantissa >> 13);
    const rest = mantissa & 0x1fff;
    if (rest > 0x1000 || (rest === 0x1000 && (half & 1))) half++;
    return half;
  }
  /** What the reader makes of `value` after it went through the texture: rounded to a half float. */
  const h = (value: number) => halfToFloat(toHalfBits(value));

  /** The raw bytes of N * N texels of (X, Y, Z, 0) half floats from a function of the texel index, as `read` returns them. */
  function field(texel: (ix: number, iz: number) => [number, number, number]): Uint8Array {
    const texels = new Uint16Array(N * N * 4);
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const [x, y, z] = texel(ix, iz);
        texels.set([toHalfBits(x), toHalfBits(y), toHalfBits(z), 0], (iz * N + ix) * 4);
      }
    }
    return new Uint8Array(texels.buffer);
  }
  const flat = (y: number) => field(() => [0, y, 0]);

  /** The reads of `ocean.texture` as a spy, each answered with the next field in `answers`, or held pending. */
  function readSpy(ocean: FftOcean) {
    const resolvers: ((data: Uint8Array) => void)[] = [];
    const rejecters: ((error: Error) => void)[] = [];
    const spy = vi.spyOn(ocean.texture.color, 'read').mockImplementation(
      () =>
        new Promise<Uint8Array>((resolve, reject) => {
          resolvers.push(resolve);
          rejecters.push(reject);
        }),
    );
    return {
      spy,
      /** Answers the oldest read still open. */
      answer: (data: Uint8Array) => {
        rejecters.shift();
        resolvers.shift()!(data);
      },
      fail: (error: Error) => {
        resolvers.shift();
        rejecters.shift()!(error);
      },
    };
  }

  /** Captures at `time` with a finished frame and answers the read with `data`. */
  async function deliver(
    reader: FftOceanReader,
    reads: ReturnType<typeof readSpy>,
    time: number,
    data: Uint8Array,
  ): Promise<void> {
    const before = reads.spy.mock.calls.length;
    reader.capture(finishedFrame(), time);
    await flush();
    expect(reads.spy.mock.calls.length, `a read starts at t = ${time}`).toBe(before + 1);
    reads.answer(data);
    await flush();
  }

  let ocean: FftOcean;
  let reader: FftOceanReader;
  let reads: ReturnType<typeof readSpy>;

  beforeEach(async () => {
    ocean = await createFftOcean(gpu);
    reads = readSpy(ocean);
    reader = createFftOceanReader(ocean);
  });

  afterEach(() => {
    reader.dispose();
    ocean.dispose();
  });

  it('answers 0 and not ready before the first copy has arrived', async () => {
    expect(reader.ready).toBe(false);
    expect(reader.heightAt(10, 20, 0)).toBe(0);
    expect(reader.normalAt(10, 20, 0)).toEqual([0, 1, 0]);
    reader.capture(finishedFrame(), 0);
    await flush();
    // The read has started but has not arrived.
    expect(reads.spy).toHaveBeenCalledTimes(1);
    expect(reader.ready).toBe(false);
    expect(reader.heightAt(10, 20, 0)).toBe(0);
    reads.answer(flat(0.01));
    await flush();
    expect(reader.ready).toBe(true);
    expect(reader.heightAt(10, 20, 0)).toBeCloseTo(h(0.01) * 34, 5);
  });

  it('reads `texture` at the given rate of the times it is given: 10 reads per second at 60 frames per second', async () => {
    const starts: number[] = [];
    let now = 0;
    reads.spy.mockImplementation(() => {
      starts.push(now);
      return Promise.resolve(flat(0.01));
    });
    for (let index = 0; index < 180; index++) {
      now = index / 60;
      reader.capture(finishedFrame(), now);
      await flush();
    }
    expect(starts).toHaveLength(30);
    for (let index = 1; index < starts.length; index++) expect(starts[index]! - starts[index - 1]!).toBeGreaterThanOrEqual(0.1 - 1e-9);
    // Another rate.
    starts.length = 0;
    const slow = createFftOceanReader(ocean, { rate: 2 });
    for (let index = 0; index < 180; index++) {
      now = index / 60;
      slow.capture(finishedFrame(), now);
      await flush();
    }
    expect(starts).toHaveLength(6);
    slow.dispose();
  });

  it('never starts a read while one is running, however late it is', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    for (const time of [0.1, 0.2, 0.5, 3]) {
      reader.capture(finishedFrame(), time);
      await flush();
    }
    expect(reads.spy).toHaveBeenCalledTimes(1);
    reads.answer(flat(0.01));
    await flush();
    // Free again, and long overdue: the very next capture reads.
    reader.capture(finishedFrame(), 3.05);
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(2);
  });

  it('does not read before the frame is done, and never opens a frame', async () => {
    const pending = fakeFrame();
    reader.capture(pending.frame, 0);
    await flush();
    expect(reads.spy).not.toHaveBeenCalled();
    pending.finish();
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(1);
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
  });

  it('ignores a result that arrives after dispose, and does nothing after it', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    reader.dispose();
    reads.answer(flat(0.01));
    await flush();
    expect(reader.ready).toBe(false);
    expect(reader.heightAt(0, 0, 0)).toBe(0);
    reader.capture(finishedFrame(), 5);
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(1);
    expect(() => reader.dispose()).not.toThrow();
  });

  it('does not start a read when it is disposed before the frame is done', async () => {
    const pending = fakeFrame();
    reader.capture(pending.frame, 0);
    reader.dispose();
    pending.finish();
    await flush();
    expect(reads.spy).not.toHaveBeenCalled();
  });

  it.each([
    ['windSpeed', { windSpeed: 12 }],
    ['windDirection', { windDirection: [0, 1] as [number, number] }],
    ['amplitude', { amplitude: 2 }],
    ['patchSize', { patchSize: 200 }],
  ])('ignores a result that arrives after a change of %s, and reads again afterwards', async (_name, change) => {
    reader.capture(finishedFrame(), 0);
    await flush();
    ocean.set(change);
    reads.answer(flat(0.01));
    await flush();
    expect(reader.ready).toBe(false);
    expect(reader.heightAt(0, 0, 0)).toBe(0);
    // Still one read running until it arrived; now a read of the new field starts and is kept.
    await deliver(reader, reads, 0.2, flat(0.02));
    expect(reader.ready).toBe(true);
    expect(reader.heightAt(0, 0, 0.2)).toBeCloseTo(h(0.02) * 34, 5);
  });

  it('drops the older copies after a change, and keeps them when `set` changes nothing', async () => {
    await deliver(reader, reads, 0, flat(0.01));
    await deliver(reader, reads, 0.1, flat(0.03));
    const halfway = ((h(0.01) + h(0.03)) / 2) * 34;
    expect(reader.heightAt(0, 0, 0.05)).toBeCloseTo(halfway, 5);
    ocean.set({ windSpeed: 24, amplitude: 4, patchSize: 265 });
    expect(reader.ready).toBe(true);
    expect(reader.heightAt(0, 0, 0.05)).toBeCloseTo(halfway, 5);
    ocean.set({ windSpeed: 13 });
    expect(reader.ready).toBe(false);
    expect(reader.heightAt(0, 0, 0.05)).toBe(0);
  });

  it('does not report a read that failed because the ocean was disposed', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    ocean.dispose();
    reads.fail(new Error('texture destroyed'));
    await flush();
    expect(reader.ready).toBe(false);
    // The failed read is over: nothing is running any more (the ocean is gone, so no new one starts).
    expect(() => reader.capture(finishedFrame(), 1)).not.toThrow();
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(1);
  });

  it('blends the two newest copies in time, continues the line for one read interval, then holds', async () => {
    // Heights of the three copies, after the round trip through half floats.
    const [y1, y2, y3] = [h(0.01) * 34, h(0.03) * 34, h(0.05) * 34];
    const line = (u: number) => y1 + u * (y2 - y1); // 0 at t = 1, 1 at t = 1.1
    await deliver(reader, reads, 1, flat(0.01));
    // One copy only: held at any time.
    for (const time of [0, 1, 1.05, 9]) expect(reader.heightAt(0, 0, time)).toBeCloseTo(y1, 5);
    await deliver(reader, reads, 1.1, flat(0.03));
    const at = (time: number) => reader.heightAt(0, 0, time);
    expect(at(1)).toBeCloseTo(y1, 5);
    expect(at(1.05)).toBeCloseTo(line(0.5), 5); // halfway
    expect(at(1.075)).toBeCloseTo(line(0.75), 5);
    expect(at(1.1)).toBeCloseTo(y2, 5);
    expect(at(1.15)).toBeCloseTo(line(1.5), 5); // the same line, past the newest
    expect(at(1.2)).toBeCloseTo(line(2), 5); // one read interval past it
    expect(at(1.5)).toBeCloseTo(line(2), 5); // and then it holds
    expect(at(60)).toBeCloseTo(line(2), 5);
    expect(at(0.5)).toBeCloseTo(y1, 5); // earlier than the older copy: held
    // A third copy replaces the oldest.
    await deliver(reader, reads, 1.2, flat(0.05));
    expect(at(1.1)).toBeCloseTo(y2, 5);
    expect(at(1.15)).toBeCloseTo((y2 + y3) / 2, 5);
    expect(at(1.0)).toBeCloseTo(y2, 5); // earlier than the older copy (now t = 1.1): held
  });

  it('starts from the newest copy alone when time goes backwards', async () => {
    await deliver(reader, reads, 5, flat(0.01));
    await deliver(reader, reads, 5.1, flat(0.03));
    await deliver(reader, reads, 2, flat(0.05));
    expect(reader.heightAt(0, 0, 2)).toBeCloseTo(h(0.05) * 34, 5);
    expect(reader.heightAt(0, 0, 5.05)).toBeCloseTo(h(0.05) * 34, 5);
  });

  it('scales the field as the shader does: -X * choppy, Y * height, -Z * choppy, and finds the rest position under a world point', async () => {
    // X is 1/16 and Z is 1/32 everywhere, so a point at rest (x, z) lands at (x - X * choppy, z - Z * choppy). Y rises
    // with both texel indices, (4 ix + iz) / 4096: a half float holds those exactly, so the bilinear sample stays
    // exact, and an answer that ignores Z, or takes its sign the wrong way, is a different number.
    const ramp = field((ix, iz) => [0.0625, (4 * ix + iz) / 4096, 0.03125]);
    const own = createFftOceanReader(ocean, { height: 20, choppy: 10 });
    await deliver(own, reads, 0, ramp);
    // World (100, 7) comes from rest (100 + 0.0625 * 10, 7 + 0.03125 * 10) = (100.625, 7.3125). Texel centres are at
    // (i + 0.5) * patch / N, so a position is at texel coordinate x / patch * N - 0.5.
    const texelOf = (rest: number) => (rest / 265) * N - 0.5;
    const heightOf = (restX: number, restZ: number, scale: number) => ((4 * texelOf(restX) + texelOf(restZ)) / 4096) * scale;
    expect(own.heightAt(100, 7, 0)).toBeCloseTo(heightOf(100.625, 7.3125, 20), 5);
    // The sign and the use of Z each matter by more than the tolerance.
    expect(Math.abs(heightOf(100.625, 7.3125, 20) - heightOf(100.625, 6.6875, 20))).toBeGreaterThan(0.001);
    expect(Math.abs(heightOf(100.625, 7.3125, 20) - heightOf(99.375, 7.3125, 20))).toBeGreaterThan(0.01);
    expect(Math.abs(heightOf(100.625, 7.3125, 20) - heightOf(100.625, 7, 20))).toBeGreaterThan(0.001);
    // With the default scales it would be a different number.
    expect(Math.abs(heightOf(100.625, 7.3125, 20) - heightOf(100.625, 7.3125, 34))).toBeGreaterThan(0.01);
    own.dispose();

    const defaults = createFftOceanReader(ocean);
    await deliver(defaults, reads, 0, ramp);
    expect(defaults.heightAt(100, 7, 0)).toBeCloseTo(heightOf(100 + 0.0625 * 14, 7 + 0.03125 * 14, 34), 5);
    defaults.dispose();
  });

  it('wraps every patchSize, also across the seam of the texture', async () => {
    await deliver(reader, reads, 0, field((ix, iz) => [0.01 * Math.sin(ix / 9), ix / 1024 + iz / 4096, 0.01 * Math.cos(iz / 7)]));
    for (const [x, z] of [[10, 20], [-0.3, 0.2], [264.9, 130], [-300, -400], [0, 0]] as const) {
      const here = reader.heightAt(x, z, 0);
      expect(reader.heightAt(x + 265, z, 0)).toBeCloseTo(here, 6);
      expect(reader.heightAt(x, z - 265, 0)).toBeCloseTo(here, 6);
      expect(reader.heightAt(x + 3 * 265, z + 2 * 265, 0)).toBeCloseTo(here, 6);
      const n = reader.normalAt(x, z, 0);
      expect(reader.normalAt(x + 265, z, 0)[1]).toBeCloseTo(n[1], 6);
    }
    expect(Number.isFinite(reader.heightAt(-1e4, 1e4, 0))).toBe(true);
  });

  it('gives a unit normal that is +y on a flat sea and leans away from a rising slope', async () => {
    await deliver(reader, reads, 0, flat(0.02));
    expect(reader.normalAt(5, 5, 0)).toEqual([0, 1, 0]);
    reader.dispose();
    const tilted = createFftOceanReader(ocean, { choppy: 0 });
    // Y rises along x by 1 / 1024 per texel, 34 / 1024 m per texel of 265 / 256 m: slope ~ 0.0321.
    await deliver(tilted, reads, 0, field((ix) => [0, ix / 1024, 0]));
    const normal = tilted.normalAt(100, 50, 0);
    const slope = 34 / 1024 / (265 / 256);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 10);
    expect(normal[0]).toBeCloseTo(-slope / Math.hypot(1, slope), 5);
    expect(normal[1]).toBeCloseTo(1 / Math.hypot(1, slope), 5);
    expect(normal[2]).toBeCloseTo(0, 8);
    tilted.dispose();
  });

  it('stamps a copy with the latest time noted before its read starts, not the time of the capture that started it', async () => {
    await deliver(reader, reads, 1, flat(0.01));
    // Capture at t = 2 on a frame that is not done yet; the next frame (t = 2.5) is captured before it finishes.
    const first = fakeFrame();
    reader.capture(first.frame, 2);
    reader.capture(finishedFrame(), 2.5); // no read starts (one is waiting), but the time is noted
    first.finish();
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(2);
    reads.answer(flat(0.03));
    await flush();
    const [y1, y2] = [h(0.01) * 34, h(0.03) * 34];
    // The copy is the field of t = 2.5: at 2.5 it is the copy itself, halfway between the copies it is the average.
    expect(reader.heightAt(0, 0, 2.5)).toBeCloseTo(y2, 5);
    expect(reader.heightAt(0, 0, 1.75)).toBeCloseTo((y1 + y2) / 2, 5);
  });

  it('keeps a failed read, and throws it once from the next capture', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    reads.fail(new Error('map failed'));
    await flush();
    expect(reader.ready).toBe(false);
    expect(() => reader.capture(finishedFrame(), 0.5)).toThrow('map failed');
    // Thrown once: the next capture goes on, and a new read works.
    await deliver(reader, reads, 0.6, flat(0.01));
    expect(reader.ready).toBe(true);
  });

  it('keeps a read that came back with an unexpected layout, and throws it from the next capture', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    reads.answer(new Uint8Array(N * 4 * 2 * N + 256 * 2)); // 256 bytes too many: as if the rows were padded
    await flush();
    expect(reader.ready).toBe(false);
    expect(() => reader.capture(finishedFrame(), 0.5)).toThrow(/expected 524288/);
    expect(() => reader.capture(finishedFrame(), 0.6)).not.toThrow();
  });

  it('starts a new read at the first capture after the running read ended when a parameter changed, however soon it is', async () => {
    reader.capture(finishedFrame(), 0);
    await flush();
    ocean.set({ windSpeed: 12 });
    reader.capture(finishedFrame(), 0.01); // the stale read is still running
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(1);
    reads.answer(flat(0.01)); // stale: ignored
    await flush();
    expect(reader.ready).toBe(false);
    // Only 0.02 s after the start of the read that was dropped, far inside the interval: it reads at once.
    reader.capture(finishedFrame(), 0.02);
    await flush();
    expect(reads.spy).toHaveBeenCalledTimes(2);
    reads.answer(flat(0.02));
    await flush();
    expect(reader.ready).toBe(true);
    expect(reader.heightAt(0, 0, 0.02)).toBeCloseTo(h(0.02) * 34, 5);
  });

  it('decodes every half float as the library does: all 65,536 patterns against `readFloats` of a texture that holds them', async () => {
    const holder = gpu.device.createTexture({
      kind: '2d',
      size: [256, 256],
      format: 'r16float',
      usage: ['copy_src', 'copy_dst'],
    });
    const patterns = Uint16Array.from({ length: 65536 }, (_, index) => index);
    gpu.gpu.queue.writeTexture({ texture: holder.gpu }, patterns, { bytesPerRow: 512 }, [256, 256]);
    const expected = await holder.readFloats({ mipLevel: 0, region: 'all' });
    expect(expected).toHaveLength(65536);
    const differing: string[] = [];
    for (let bits = 0; bits < 65536; bits++) {
      if (!Object.is(halfToFloat(bits), expected[bits]!)) differing.push(bits.toString(16));
    }
    expect(differing.slice(0, 8)).toEqual([]);
    holder.destroy();
  });

  it('checks its options', () => {
    expect(() => createFftOceanReader(ocean, { rate: 0 })).toThrow(/rate/);
    expect(() => createFftOceanReader(ocean, { rate: Number.NaN })).toThrow(/rate/);
    expect(() => createFftOceanReader(ocean, { height: Number.POSITIVE_INFINITY })).toThrow(/height/);
    expect(() => createFftOceanReader(ocean, { choppy: Number.NaN })).toThrow(/choppy/);
    expect(() => reader.capture(finishedFrame(), Number.NaN)).toThrow(/time/);
  });
});
