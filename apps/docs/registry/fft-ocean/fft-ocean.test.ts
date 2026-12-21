import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, frame, getMockGPUDeviceInstrumentation, init, target } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The primitive imports `frame`, `frameLoop`, `compute`, `effect` and `storage` from 'vgpu'. Wrap them so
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
  /** `storage()` throws once, when this many buffers exist: how a test makes one field of several fail. */
  failStorageAt: Number.POSITIVE_INFINITY,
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
    if (spies.buffers.length === spies.failStorageAt) {
      spies.failStorageAt = Number.POSITIVE_INFINITY;
      throw new Error('out of memory');
    }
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

import {
  createFftOcean,
  createFftOceanCascades,
  createFftOceanReader,
  fftOceanCascadesLostVarianceCpu,
  fftOceanCascadesSlopeVariance,
  fftOceanCascadesUniform,
  fftOceanSlopeVariance,
  fftOceanSurfaceUniform,
  halfToFloat,
  type FftOcean,
  type FftOceanCascades,
  type FftOceanReader,
} from './fft-ocean';
import { N as GRID, cascadePlan, gauss as referenceGauss, phillips as referencePhillips, waveVector, type ReferenceOptions } from './reference';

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
interface Sim {
  windDir: number[];
  windSpeed: number;
  amplitude: number;
  patchSize: number;
  time: number;
  band: number[];
  smallWaveCutoff: number;
  seed: number;
}
const sim = (dispatch: RecordedDispatch) => dispatch.bindings.sim as Sim;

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
  spies.failStorageAt = Number.POSITIVE_INFINITY;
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

describe('createFftOcean: band, smallWaveCutoff and seed', () => {
  const firstSim = async (options: Parameters<typeof createFftOcean>[1]) => {
    const ocean = await createFftOcean(gpu, options);
    const [first] = encodeOnce(ocean, 0) as [Extract<RecordedPass, { kind: 'compute' }>];
    const parameters = sim(first.dispatches[0]!);
    ocean.dispose();
    return parameters;
  };

  it('sends today\'s sea by default: every wave, the shader\'s own cutoff, seed 0', async () => {
    const parameters = await firstSim({});
    expect(parameters.band).toEqual([0, 1e30]);
    expect(parameters.smallWaveCutoff).toBe(-1);
    expect(parameters.seed).toBe(0);
  });

  it('sends the band, with Infinity as 1e30', async () => {
    expect((await firstSim({ band: [0.5, 2] })).band).toEqual([0.5, 2]);
    expect((await firstSim({ band: [3, Number.POSITIVE_INFINITY] })).band).toEqual([3, 1e30]);
  });

  it('sends the cutoff and the seed once given, and a cutoff of 0', async () => {
    expect(await firstSim({ smallWaveCutoff: 0.0175, seed: 4294967295 })).toMatchObject({ smallWaveCutoff: 0.0175, seed: 4294967295 });
    expect((await firstSim({ smallWaveCutoff: 0 })).smallWaveCutoff).toBe(0);
  });

  it('rejects a band, a cutoff or a seed that cannot work, before creating anything', async () => {
    for (const band of [[1, 1], [2, 1], [-0.1, 1], [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY], [Number.NaN, 1], [0, Number.NaN]] as [number, number][]) {
      await expect(createFftOcean(gpu, { band }), JSON.stringify(band)).rejects.toThrow(RangeError);
      await expect(createFftOcean(gpu, { band }), JSON.stringify(band)).rejects.toThrow(/^fft-ocean: band/);
    }
    for (const smallWaveCutoff of [-1, -0.001, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(createFftOcean(gpu, { smallWaveCutoff }), String(smallWaveCutoff)).rejects.toThrow(/^fft-ocean: smallWaveCutoff/);
    }
    for (const seed of [-1, 1.5, 4294967296, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(createFftOcean(gpu, { seed }), String(seed)).rejects.toThrow(RangeError);
      await expect(createFftOcean(gpu, { seed }), String(seed)).rejects.toThrow(/^fft-ocean: seed/);
    }
    expect(spies.buffers).toHaveLength(0);
  });

  it('accepts a band that holds no cell: the field is flat, not an error', async () => {
    expect((await firstSim({ band: [1e6, Number.POSITIVE_INFINITY] })).band).toEqual([1e6, 1e30]);
  });

  it('rebuilds the initial spectrum once after a band, cutoff or seed change, and not for equal values', async () => {
    const ocean = await createFftOcean(gpu, { band: [0.5, 2], smallWaveCutoff: 0.1, seed: 3 });
    encodeOnce(ocean, 0);
    ocean.set({ band: [0.5, 2], smallWaveCutoff: 0.1, seed: 3 });
    expect(labels(encodeOnce(ocean, 1)[0]!)).toEqual(PIPELINE);
    for (const change of [{ band: [0.6, 2] as const }, { band: [0.5, Number.POSITIVE_INFINITY] as const }, { smallWaveCutoff: 0.2 }, { seed: 4 }]) {
      ocean.set(change);
      const [first] = encodeOnce(ocean, 1) as [Extract<RecordedPass, { kind: 'compute' }>];
      expect(labels(first), JSON.stringify(change)).toEqual(KERNELS);
      const seen = sim(first.dispatches[0]!) as unknown as Record<string, unknown>;
      const [key, value] = Object.entries(change)[0]!;
      if (key === 'band') expect(seen.band).toEqual([value[0], Number.isFinite(value[1]) ? value[1] : 1e30]);
      else expect(seen[key]).toBe(value);
      expect(labels(encodeOnce(ocean, 2)[0]!)).toEqual(PIPELINE);
    }
    ocean.dispose();
  });

  it('keeps a cutoff once given: there is no way back to the default', async () => {
    const ocean = await createFftOcean(gpu);
    encodeOnce(ocean, 0);
    ocean.set({ patchSize: 100 });
    const [before] = encodeOnce(ocean, 1) as [Extract<RecordedPass, { kind: 'compute' }>];
    expect(sim(before.dispatches[0]!)).toMatchObject({ patchSize: 100, smallWaveCutoff: -1 });
    ocean.set({ smallWaveCutoff: 0.3 });
    ocean.set({ patchSize: 120 });
    const [after] = encodeOnce(ocean, 2) as [Extract<RecordedPass, { kind: 'compute' }>];
    expect(sim(after.dispatches[0]!)).toMatchObject({ patchSize: 120, smallWaveCutoff: 0.3 });
    expect(() => ocean.set({ smallWaveCutoff: -1 })).toThrow(/smallWaveCutoff/);
    ocean.dispose();
  });

  it('rejects bad values in set without changing anything, also when only one of several is bad', async () => {
    const ocean = await createFftOcean(gpu, { band: [0.5, 2] });
    encodeOnce(ocean, 0);
    expect(() => ocean.set({ windSpeed: 30, band: [2, 1] })).toThrow(/^fft-ocean: band/);
    expect(() => ocean.set({ windSpeed: 30, smallWaveCutoff: -1 })).toThrow(/smallWaveCutoff/);
    expect(() => ocean.set({ windSpeed: 30, seed: 0.5 })).toThrow(/^fft-ocean: seed/);
    const [first] = encodeOnce(ocean, 1) as [Extract<RecordedPass, { kind: 'compute' }>];
    expect(labels(first)).toEqual(PIPELINE);
    expect(sim(first.dispatches[0]!)).toMatchObject({ windSpeed: 24, band: [0.5, 2], seed: 0 });
    ocean.dispose();
  });
});

describe('createFftOceanCascades', () => {
  type ComputePass = Extract<RecordedPass, { kind: 'compute' }>;
  type RenderPass = Extract<RecordedPass, { kind: 'render' }>;

  const DEFAULT_SIZES = [265, 43, 7] as const;
  const closeTo = (actual: number, expected: number) => expect(actual / expected).toBeCloseTo(1, 12);

  /** Encodes once into a recording frame. */
  function encodeSea(sea: FftOceanCascades, time: number): RecordedPass[] {
    const { frame: recorder, passes } = recordingFrame();
    sea.encode(recorder, time);
    return passes;
  }

  /** The `sim` that each of the three fields' `init` received at its first encode. */
  const initSims = (passes: RecordedPass[]): Sim[] =>
    [0, 2, 4].map((index) => {
      const init = (passes[index] as ComputePass).dispatches[0]!;
      expect(init.label).toBe('fft-ocean-init');
      return sim(init);
    });

  const sizesOf = (seas: Sim[]) => seas.map((one) => one.patchSize);

  it('is async and its compute pipelines are compiled when it resolves (the gpu shares one pipeline per shader)', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const pending = createFftOceanCascades(gpu);
    expect(pending).toBeInstanceOf(Promise);
    const sea = await pending;
    // 12 kernels, 4 shaders: the gpu caches a pipeline per shader, so the three fields share them.
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(4);
    const before = instrumentation?.calls.createComputePipeline;
    frame(gpu, (current) => sea.encode(current, 1));
    expect(instrumentation?.calls.createComputePipeline).toBe(before);
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(4);
    sea.dispose();
  });

  it('encodes 3 compute passes and 3 bake passes, in the order compute 0, bake 0, compute 1, bake 1, compute 2, bake 2', async () => {
    const sea = await createFftOceanCascades(gpu);
    const passes = encodeSea(sea, 2.5);
    expect(passes.map((pass) => pass.kind)).toEqual(['compute', 'render', 'compute', 'render', 'compute', 'render']);
    expect(sizesOf(initSims(passes))).toEqual([...DEFAULT_SIZES]);
    for (const index of [0, 1, 2]) {
      const computePass = passes[index * 2] as ComputePass;
      const bake = passes[index * 2 + 1] as RenderPass;
      expect(labels(computePass)).toEqual(KERNELS);
      expect(computePass.dispatches.map((d) => d.workgroups)).toEqual([[32, 32, 1], [32, 32, 1], [256, 1, 1], [256, 1, 1]]);
      expect(sim(computePass.dispatches[1]!).time).toBe(2.5);
      expect(sim(computePass.dispatches[1]!).patchSize).toBe(DEFAULT_SIZES[index]);
      expect(bake.label).toBe('fft-ocean-bake');
      // The bake after compute `index` writes the texture of cascade `index`.
      expect(bake.target).toBe(sea.cascades[index]!.texture);
    }
    // Three distinct textures, 256 x 256 rgba16float, and later frames do not rebuild the spectra.
    expect(new Set(sea.cascades.map((field) => field.texture)).size).toBe(3);
    for (const field of sea.cascades) expect(field.texture.format).toBe('rgba16float');
    const later = encodeSea(sea, 3);
    expect([0, 2, 4].map((index) => labels(later[index]!))).toEqual([PIPELINE, PIPELINE, PIPELINE]);
    sea.dispose();
  });

  it('the three fields share nothing: 24 buffers of 5 MiB each three times, 3 targets', async () => {
    const sea = await createFftOceanCascades(gpu);
    expect(spies.buffers).toHaveLength(24);
    expect(spies.buffers.reduce((sum, buffer) => sum + buffer.bytes, 0)).toBe(3 * (2 * 256 * 256 * 16 + 6 * 256 * 256 * 8));
    expect(spies.targets).toHaveLength(3);
    sea.dispose();
  });

  it('creates each field with the options of the contract (defaults 265, 43, 7 m; amplitude 4; cutoff 7 / 400)', async () => {
    const sea = await createFftOceanCascades(gpu);
    const seen = initSims(encodeSea(sea, 0));
    // Amplitudes: 4 * (265 / patchSize)^2 = 4, 151.919957, 5732.653061.
    closeTo(seen[0]!.amplitude, 4);
    closeTo(seen[1]!.amplitude, 4 * (265 / 43) ** 2);
    closeTo(seen[2]!.amplitude, 4 * (265 / 7) ** 2);
    expect(seen[0]!.amplitude).toBeCloseTo(4, 6);
    expect(seen[1]!.amplitude).toBeCloseTo(151.919957, 5);
    expect(seen[2]!.amplitude).toBeCloseTo(5732.653061, 5);
    // Seeds 0, 1, 2: independent fields.
    expect(seen.map((one) => one.seed)).toEqual([0, 1, 2]);
    // Bands [0, b1), [b1, b2), [b2, inf) with b_i = 13 pi / patchSizes[i]: 0.94978 and 5.83439 rad/m.
    expect(seen[0]!.band[0]).toBe(0);
    closeTo(seen[0]!.band[1]!, (13 * Math.PI) / 43);
    expect(seen[1]!.band[0]).toBe(seen[0]!.band[1]);
    closeTo(seen[1]!.band[1]!, (13 * Math.PI) / 7);
    expect(seen[2]!.band[0]).toBe(seen[1]!.band[1]);
    expect(seen[2]!.band[1]).toBe(1e30);
    expect(seen[0]!.band[1]).toBeCloseTo(0.94978, 5);
    expect(seen[1]!.band[1]).toBeCloseTo(5.83439, 5);
    // One cutoff for the three, following the smallest patch.
    expect(seen.map((one) => one.smallWaveCutoff)).toEqual([0.0175, 0.0175, 0.0175]);
    // The same wind.
    for (const one of seen) {
      expect(one.windSpeed).toBe(24);
      expect(one.windDir[0]).toBeCloseTo(-Math.cos((18 * Math.PI) / 180), 12);
      expect(one.windDir[1]).toBeCloseTo(-Math.sin((18 * Math.PI) / 180), 12);
    }
    sea.dispose();
  });

  it('forwards the options of the caller: wind, amplitude, cutoff and other patch sizes', async () => {
    const sea = await createFftOceanCascades(gpu, {
      patchSizes: [400, 100, 20],
      windDirection: [0, 5],
      windSpeed: 12,
      amplitude: 2,
      smallWaveCutoff: 0.05,
    });
    expect([...sea.patchSizes]).toEqual([400, 100, 20]);
    expect(sea.cascades.map((field) => field.patchSize)).toEqual([400, 100, 20]);
    const seen = initSims(encodeSea(sea, 0));
    expect(sizesOf(seen)).toEqual([400, 100, 20]);
    closeTo(seen[0]!.amplitude, 2 * (265 / 400) ** 2);
    closeTo(seen[1]!.amplitude, 2 * (265 / 100) ** 2);
    closeTo(seen[2]!.amplitude, 2 * (265 / 20) ** 2);
    closeTo(seen[1]!.band[0]!, (13 * Math.PI) / 100);
    closeTo(seen[1]!.band[1]!, (13 * Math.PI) / 20);
    for (const one of seen) {
      expect(one.windSpeed).toBe(12);
      expect(one.smallWaveCutoff).toBe(0.05);
      expect(one.windDir[0]).toBeCloseTo(0, 12);
      expect(one.windDir[1]).toBeCloseTo(-1, 12);
    }
    sea.dispose();
  });

  it('the bands do not overlap and leave no gap: each edge is both the end of one band and the start of the next', async () => {
    for (const patchSizes of [[265, 43, 7], [1000, 300, 60], [90, 40, 11]] as const) {
      const sea = await createFftOceanCascades(gpu, { patchSizes });
      const seen = initSims(encodeSea(sea, 0));
      expect(seen[0]!.band[0]).toBe(0);
      expect(seen[0]!.band[1]).toBe(seen[1]!.band[0]);
      expect(seen[1]!.band[1]).toBe(seen[2]!.band[0]);
      expect(seen[2]!.band[1]).toBe(1e30);
      sea.dispose();
    }
  });

  it('validates patchSizes: exactly three, finite, positive, decreasing, neighbour ratios from 2 to 9', async () => {
    const bad: unknown[] = [
      [],
      [265, 43],
      [265, 43, 7, 1],
      [265, 43, 0],
      [265, 43, -7],
      [265, Number.NaN, 7],
      [Number.POSITIVE_INFINITY, 43, 7],
      [265, 265, 7], // not strictly decreasing
      [7, 43, 265],
      [265, 300, 7],
      [265, 200, 7], // ratio 1.3
      [265, 43, 24], // ratio 1.8
      [2000, 100, 10], // ratio 20
      [265, 29, 7], // ratio 9.14
      'abc',
      undefined as unknown as number[],
    ];
    for (const patchSizes of bad.slice(0, -1)) {
      const attempt = createFftOceanCascades(gpu, { patchSizes: patchSizes as [number, number, number] });
      await expect(attempt, JSON.stringify(patchSizes)).rejects.toThrow(RangeError);
      await expect(createFftOceanCascades(gpu, { patchSizes: patchSizes as [number, number, number] })).rejects.toThrow(/^fft-ocean: patchSizes/);
    }
    // The edges are allowed: ratios 2 and 9.
    for (const patchSizes of [[80, 40, 20], [810, 90, 10], [265, 43, 7]] as const) {
      const sea = await createFftOceanCascades(gpu, { patchSizes: [...patchSizes] });
      sea.dispose();
    }
    expect(spies.buffers.length).toBe(72);
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
  });

  it('says what is wrong with patchSizes', async () => {
    await expect(createFftOceanCascades(gpu, { patchSizes: [265, 43] as unknown as [number, number, number] })).rejects.toThrow(/exactly three/);
    await expect(createFftOceanCascades(gpu, { patchSizes: [265, 43, 0] })).rejects.toThrow(/above 0/);
    await expect(createFftOceanCascades(gpu, { patchSizes: [265, 265, 7] })).rejects.toThrow(/decreasing/);
    await expect(createFftOceanCascades(gpu, { patchSizes: [7, 43, 265] })).rejects.toThrow(/decreasing/);
    await expect(createFftOceanCascades(gpu, { patchSizes: [265, 200, 7] })).rejects.toThrow(/ratio from 2 to 9/);
    await expect(createFftOceanCascades(gpu, { patchSizes: [2000, 100, 10] })).rejects.toThrow(/ratio from 2 to 9/);
  });

  it('rejects wind, amplitude and cutoff that cannot work, before creating anything', async () => {
    spies.buffers.length = 0;
    await expect(createFftOceanCascades(gpu, { windSpeed: 0 })).rejects.toThrow(/windSpeed/);
    await expect(createFftOceanCascades(gpu, { amplitude: -1 })).rejects.toThrow(/amplitude/);
    await expect(createFftOceanCascades(gpu, { windDirection: [0, 0] })).rejects.toThrow(/windDirection/);
    await expect(createFftOceanCascades(gpu, { smallWaveCutoff: -0.1 })).rejects.toThrow(/^fft-ocean: smallWaveCutoff/);
    await expect(createFftOceanCascades(gpu, { smallWaveCutoff: Number.NaN })).rejects.toThrow(/^fft-ocean: smallWaveCutoff/);
    expect(spies.buffers).toHaveLength(0);
  });

  it('disposes the fields that were created when one rejects, and rejects with the error', async () => {
    // Fields are created in order, 8 buffers each: the second one runs out of memory at its 4th.
    spies.failStorageAt = 12;
    await expect(createFftOceanCascades(gpu)).rejects.toThrow('out of memory');
    spies.failStorageAt = Number.POSITIVE_INFINITY;
    // 8 buffers of the first field, 4 of the second (released by its own cleanup), 8 of the third.
    expect(spies.buffers).toHaveLength(20);
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
    expect(spies.targets).toHaveLength(2);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
  });

  it('disposes all three fields when every compile fails', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createComputePipelineAsync').mockRejectedValue(new Error('compile failed'));
    await expect(createFftOceanCascades(gpu)).rejects.toThrow(/compilation failed/);
    failing.mockRestore();
    expect(spies.buffers).toHaveLength(24);
    expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
    expect(spies.targets).toHaveLength(3);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
  });

  it('exposes the three fields, a linear repeating sampler and the patch sizes', async () => {
    const sea = await createFftOceanCascades(gpu);
    expect(sea.cascades).toHaveLength(3);
    expect(sea.sampler).toBe(sea.cascades[0].sampler);
    expect([...sea.patchSizes]).toEqual([265, 43, 7]);
    for (const field of sea.cascades) expect([...field.texture.size]).toEqual([256, 256]);
    sea.dispose();
  });

  describe('set', () => {
    it('forwards wind speed, wind direction and amplitude to all three fields, which rebuild once', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      sea.set({ windSpeed: 30, windDirection: [1, 0], amplitude: 8 });
      const passes = encodeSea(sea, 1);
      for (const index of [0, 2, 4]) expect(labels(passes[index]!)).toEqual(KERNELS);
      const seen = initSims(passes);
      for (const [index, one] of seen.entries()) {
        expect(one.windSpeed).toBe(30);
        expect(one.windDir).toEqual([-1, 0]);
        closeTo(one.amplitude, 8 * (265 / DEFAULT_SIZES[index]!) ** 2);
        // What did not change is still what it was.
        expect(one.seed).toBe(index);
        expect(one.smallWaveCutoff).toBe(0.0175);
      }
      expect(labels(encodeSea(sea, 2)[0]!)).toEqual(PIPELINE);
      sea.dispose();
    });

    it('forwards each one on its own: a change of wind direction reaches every field', async () => {
      for (const change of [{ windSpeed: 10 }, { windDirection: [0, 1] as const }, { amplitude: 1 }, { smallWaveCutoff: 0.2 }, { patchSizes: [300, 60, 12] as const }]) {
        const sea = await createFftOceanCascades(gpu);
        encodeSea(sea, 0);
        sea.set(change);
        const passes = encodeSea(sea, 1);
        expect([0, 2, 4].map((index) => labels(passes[index]!)), JSON.stringify(change)).toEqual([KERNELS, KERNELS, KERNELS]);
        sea.dispose();
      }
    });

    it('does not rebuild anything for values it already has, or nothing', async () => {
      const sea = await createFftOceanCascades(gpu, { windDirection: [3, 4] });
      encodeSea(sea, 0);
      sea.set({});
      sea.set({ windSpeed: 24, amplitude: 4, patchSizes: [265, 43, 7], smallWaveCutoff: 0.0175, windDirection: [3, 4] });
      const passes = encodeSea(sea, 1);
      expect([0, 2, 4].map((index) => labels(passes[index]!))).toEqual([PIPELINE, PIPELINE, PIPELINE]);
      sea.dispose();
    });

    it('a new smallWaveCutoff reaches the three fields', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      sea.set({ smallWaveCutoff: 0.2 });
      expect(initSims(encodeSea(sea, 1)).map((one) => one.smallWaveCutoff)).toEqual([0.2, 0.2, 0.2]);
      sea.dispose();
    });

    it('new patch sizes change every field\'s patch, amplitude and band, and the default cutoff follows the smallest patch', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      sea.set({ patchSizes: [300, 60, 12] });
      expect([...sea.patchSizes]).toEqual([300, 60, 12]);
      expect(sea.cascades.map((field) => field.patchSize)).toEqual([300, 60, 12]);
      const seen = initSims(encodeSea(sea, 1));
      expect(sizesOf(seen)).toEqual([300, 60, 12]);
      closeTo(seen[1]!.amplitude, 4 * (265 / 60) ** 2);
      closeTo(seen[2]!.amplitude, 4 * (265 / 12) ** 2);
      expect(seen[0]!.band[0]).toBe(0);
      closeTo(seen[0]!.band[1]!, (13 * Math.PI) / 60);
      closeTo(seen[1]!.band[1]!, (13 * Math.PI) / 12);
      expect(seen[2]!.band[0]).toBe(seen[1]!.band[1]);
      expect(seen.map((one) => one.smallWaveCutoff)).toEqual([12 / 400, 12 / 400, 12 / 400]);
      sea.dispose();
    });

    it('keeps a cutoff the caller gave when the patch sizes change', async () => {
      const sea = await createFftOceanCascades(gpu, { smallWaveCutoff: 0.05 });
      encodeSea(sea, 0);
      sea.set({ patchSizes: [300, 60, 12] });
      expect(initSims(encodeSea(sea, 1)).map((one) => one.smallWaveCutoff)).toEqual([0.05, 0.05, 0.05]);
      sea.dispose();
    });

    it('keeps a cutoff given later by set when the patch sizes change after it', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      sea.set({ smallWaveCutoff: 0.2 });
      sea.set({ patchSizes: [300, 60, 12] });
      expect(initSims(encodeSea(sea, 1)).map((one) => one.smallWaveCutoff)).toEqual([0.2, 0.2, 0.2]);
      sea.dispose();
    });

    it('a change of amplitude after new patch sizes uses the new sizes', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      sea.set({ patchSizes: [300, 60, 12] });
      sea.set({ amplitude: 1 });
      const seen = initSims(encodeSea(sea, 1));
      closeTo(seen[0]!.amplitude, (265 / 300) ** 2);
      closeTo(seen[2]!.amplitude, (265 / 12) ** 2);
      sea.dispose();
    });

    it('changes nothing when a value is bad, also when only one of several is', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      const bad = [
        { windSpeed: 30, patchSizes: [265, 265, 7] as const },
        { windSpeed: 30, patchSizes: [265, 43] as unknown as readonly [number, number, number] },
        { windSpeed: 30, patchSizes: [2000, 100, 10] as const },
        { windSpeed: 30, amplitude: Number.NaN },
        { windSpeed: 30, windDirection: [0, 0] as const },
        { windSpeed: 30, smallWaveCutoff: -1 },
        { windSpeed: -1 },
        { amplitude: Number.MAX_VALUE },
      ];
      for (const change of bad) expect(() => sea.set(change), JSON.stringify(change)).toThrow(/fft-ocean:/);
      expect(() => sea.set({ patchSizes: [265, 43, 24] })).toThrow(/^fft-ocean: patchSizes/);
      const passes = encodeSea(sea, 1);
      expect([0, 2, 4].map((index) => labels(passes[index]!))).toEqual([PIPELINE, PIPELINE, PIPELINE]);
      for (const index of [0, 2, 4]) {
        expect(sim((passes[index] as ComputePass).dispatches[0]!)).toMatchObject({ windSpeed: 24 });
      }
      expect([...sea.patchSizes]).toEqual([265, 43, 7]);
      expect(sea.cascades.map((field) => field.patchSize)).toEqual([265, 43, 7]);
      sea.dispose();
    });

    it('tells a reader of cascade 0 that the field changed', async () => {
      const sea = await createFftOceanCascades(gpu);
      const reader = createFftOceanReader(sea.cascades[0]);
      encodeSea(sea, 0);
      expect(reader.ready).toBe(false);
      sea.set({ windSpeed: 20 });
      expect(reader.ready).toBe(false);
      reader.dispose();
      sea.dispose();
    });
  });

  describe('encode', () => {
    it('throws for a time that is not finite before encoding anything', async () => {
      const sea = await createFftOceanCascades(gpu);
      for (const time of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const { frame: recorder, passes } = recordingFrame();
        expect(() => sea.encode(recorder, time)).toThrow(/time/);
        expect(passes).toHaveLength(0);
      }
      // Nothing was consumed: the first good encode still builds all three spectra.
      const passes = encodeSea(sea, 0);
      expect([0, 2, 4].map((index) => labels(passes[index]!))).toEqual([KERNELS, KERNELS, KERNELS]);
      sea.dispose();
    });

    it('never calls frame() or frameLoop(), standalone dispatch() or draw(), and never advances the clock', async () => {
      const sea = await createFftOceanCascades(gpu);
      const framesBefore = clock(gpu).frameCount;
      encodeSea(sea, 0);
      sea.set({ windSpeed: 12 });
      encodeSea(sea, 1);
      sea.dispose();
      expect(spies.frame).not.toHaveBeenCalled();
      expect(spies.frameLoop).not.toHaveBeenCalled();
      expect(spies.dispatch).not.toHaveBeenCalled();
      expect(spies.draw).not.toHaveBeenCalled();
      expect(clock(gpu).frameCount).toBe(framesBefore);
    });

    it('inside a real frame: three compute passes, three render passes, one submit', async () => {
      const sea = await createFftOceanCascades(gpu);
      const device = gpu.gpu;
      const counts = { compute: 0, render: 0, dispatches: 0 };
      const createEncoder = device.createCommandEncoder.bind(device);
      vi.spyOn(device, 'createCommandEncoder').mockImplementation((descriptor) => {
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
        sea.encode(current, 1);
        expect(submit).not.toHaveBeenCalled();
      });
      expect(counts).toEqual({ compute: 3, render: 3, dispatches: 12 });
      expect(submit).toHaveBeenCalledTimes(1);
      sea.dispose();
    });
  });

  describe('dispose', () => {
    it('releases the buffers and targets of the three fields, and a second dispose does nothing', async () => {
      const sea = await createFftOceanCascades(gpu);
      encodeSea(sea, 0);
      expect(spies.buffers).toHaveLength(24);
      expect(spies.buffers.some((buffer) => buffer.destroyed)).toBe(false);
      expect(spies.targets.some((entry) => entry.destroyed)).toBe(false);
      sea.dispose();
      expect(spies.buffers.every((buffer) => buffer.destroyed)).toBe(true);
      expect(spies.targets).toHaveLength(3);
      expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
      expect(() => sea.dispose()).not.toThrow();
    });

    it('refuses encode and set afterwards with the error of the single field', async () => {
      const sea = await createFftOceanCascades(gpu);
      sea.dispose();
      const { frame: recorder, passes } = recordingFrame();
      expect(() => sea.encode(recorder, 0)).toThrow(/^fft-ocean: encode called after dispose\(\)\.$/);
      expect(() => sea.set({ windSpeed: 10 })).toThrow(/dispose/);
      expect(passes).toHaveLength(0);
    });
  });

  describe('fftOceanCascadesUniform', () => {
    it('is the value of a FftOceanCascades uniform: patch sizes, scales and weights', async () => {
      const sea = await createFftOceanCascades(gpu);
      expect(fftOceanCascadesUniform(sea)).toEqual({
        patchSizes: [265, 43, 7],
        heightScale: 34,
        weights: [1, 1, 0],
        choppyScale: 14,
      });
      expect(fftOceanCascadesUniform(sea, { height: 20, choppy: 3, weights: [1, 0.5, 2] })).toEqual({
        patchSizes: [265, 43, 7],
        heightScale: 20,
        weights: [1, 0.5, 2],
        choppyScale: 3,
      });
      expect(fftOceanCascadesUniform(sea, { height: 0, choppy: 0 })).toMatchObject({ heightScale: 0, choppyScale: 0 });
      sea.dispose();
    });

    it('follows set({ patchSizes }) when asked again, and does not alias what it was given', async () => {
      const sea = await createFftOceanCascades(gpu);
      const before = fftOceanCascadesUniform(sea);
      sea.set({ patchSizes: [300, 60, 12] });
      expect(before.patchSizes).toEqual([265, 43, 7]);
      expect(fftOceanCascadesUniform(sea).patchSizes).toEqual([300, 60, 12]);
      const weights: [number, number, number] = [1, 1, 1];
      const value = fftOceanCascadesUniform(sea, { weights });
      weights[0] = 9;
      expect(value.weights).toEqual([1, 1, 1]);
      sea.dispose();
    });

    it('rejects weights that are not three finite numbers of at least 0', async () => {
      const sea = await createFftOceanCascades(gpu);
      for (const weights of [[-1, 1, 1], [1, Number.NaN, 1], [1, 1, Number.POSITIVE_INFINITY], [1, 1], [1, 1, 1, 1]]) {
        expect(() => fftOceanCascadesUniform(sea, { weights: weights as unknown as [number, number, number] }), JSON.stringify(weights)).toThrow(RangeError);
        expect(() => fftOceanCascadesUniform(sea, { weights: weights as unknown as [number, number, number] })).toThrow(/^fft-ocean: weights/);
      }
      sea.dispose();
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Slope variance of a field, from its spectrum (contract `specular-aa` section 3), and its WGSL twin's CPU form.
// ---------------------------------------------------------------------------------------------

describe('fftOceanSlopeVariance and fftOceanCascadesSlopeVariance', () => {
  /** The sea of the `realistic-ocean` example: wind 12 m/s, fields of 1000, 120 and 15 m, cutoff 0.02 m. */
  const EXAMPLE_SEA = { patchSizes: [1000, 120, 15] as [number, number, number], windSpeed: 12, smallWaveCutoff: 0.02 };
  /** Printed with three significant digits in the contract, so a rounding of half a unit of the last digit. */
  const WORKED_VALUES = [0.00432, 0.00657, 0.0082];
  const ROUNDING = [5e-6, 5e-6, 5e-6];
  const DEFAULT_WIND: [number, number] = [Math.cos((18 * Math.PI) / 180), Math.sin((18 * Math.PI) / 180)];

  it('gives the worked values of the contract for the example sea: (0.00432, 0.00657, 0.00820) at height 34', async () => {
    const sea = await createFftOceanCascades(gpu, EXAMPLE_SEA);
    const got = fftOceanCascadesSlopeVariance(sea, { height: 34 });
    console.info(`fft-ocean slope variance, example sea (1000, 120, 15 m, wind 12, cutoff 0.02, height 34): ${got.map((v) => v.toFixed(6)).join(', ')}`);
    got.forEach((value, i) => expect(Math.abs(value - WORKED_VALUES[i]!), `field ${i}: ${value}`).toBeLessThan(ROUNDING[i]!));
    // The default height of the surface uniform is the default here.
    expect(fftOceanCascadesSlopeVariance(sea)).toEqual(got);
    sea.dispose();
  });

  it('prints the three variances of the default cascades', async () => {
    const sea = await createFftOceanCascades(gpu);
    const got = fftOceanCascadesSlopeVariance(sea);
    console.info(`fft-ocean slope variance, default cascades (265, 43, 7 m, wind 24, height 34): ${got.map((v) => v.toFixed(6)).join(', ')}`);
    got.forEach((value) => expect(value).toBeGreaterThan(0));
    sea.dispose();
  });

  it('the cascades function is the single-field function of each field, and the single-field function takes the field alone', async () => {
    const sea = await createFftOceanCascades(gpu, EXAMPLE_SEA);
    const all = fftOceanCascadesSlopeVariance(sea, { height: 20 });
    sea.cascades.forEach((field, i) => expect(fftOceanSlopeVariance(field, { height: 20 })).toBe(all[i]));
    const single = await createFftOcean(gpu, { patchSize: 15, amplitude: 4 * (265 / 15) ** 2, band: [13 * Math.PI / 15, Number.POSITIVE_INFINITY], smallWaveCutoff: 0.02, windSpeed: 12 });
    expect(fftOceanSlopeVariance(single, { height: 20 })).toBe(all[2]);
    single.dispose();
    sea.dispose();
  });

  it('is linear in amplitude and quadratic in height', async () => {
    const ocean = await createFftOcean(gpu, { amplitude: 1 });
    const base = fftOceanSlopeVariance(ocean, { height: 10 });
    expect(base).toBeGreaterThan(0);
    expect(fftOceanSlopeVariance(ocean, { height: 20 }) / base).toBeCloseTo(4, 12);
    expect(fftOceanSlopeVariance(ocean, { height: 5 }) / base).toBeCloseTo(0.25, 12);
    expect(fftOceanSlopeVariance(ocean, { height: -10 })).toBe(base);
    expect(fftOceanSlopeVariance(ocean, { height: 0 })).toBe(0);
    ocean.set({ amplitude: 3 });
    expect(fftOceanSlopeVariance(ocean, { height: 10 }) / base).toBeCloseTo(3, 12);
    ocean.set({ amplitude: 0 });
    expect(fftOceanSlopeVariance(ocean, { height: 10 })).toBe(0);
    ocean.dispose();
  });

  it('is 0 for an empty band: above the grid, and between two rings of cells', async () => {
    // Patch 100 m: |k| of the cells is 2 pi / 100 * sqrt(a^2 + b^2); the Nyquist corner is 0.0628 * 181 = 11.4 rad/m.
    const above = await createFftOcean(gpu, { patchSize: 100, band: [200, 300] });
    expect(fftOceanSlopeVariance(above)).toBe(0);
    // Between the rings sqrt(a^2 + b^2) = 3 (0.1885) and 4 (0.2513): sqrt(10) = 3.16 and sqrt(13) = 3.6 are between them.
    const between = await createFftOcean(gpu, { patchSize: 100, band: [0.1886, 0.2512] });
    expect(fftOceanSlopeVariance(between)).toBeGreaterThan(0); // sqrt(10) * 0.0628 = 0.1987 is inside
    const gap = await createFftOcean(gpu, { patchSize: 100, band: [0.2100, 0.2103] });
    expect(fftOceanSlopeVariance(gap)).toBe(0);
    above.dispose();
    between.dispose();
    gap.dispose();
  });

  it('does not depend on the seed, and a seed change keeps the cache', async () => {
    const exp = vi.spyOn(Math, 'exp');
    const ocean = await createFftOcean(gpu, { seed: 0 });
    const first = fftOceanSlopeVariance(ocean);
    exp.mockClear();
    ocean.set({ seed: 77 });
    expect(fftOceanSlopeVariance(ocean)).toBe(first);
    expect(exp.mock.calls.length, 'the seed does not drop the cache').toBe(0);
    exp.mockRestore();
    ocean.dispose();
  });

  it('is computed once per change of the spectrum: cached across calls and heights, dropped by every option but the seed', async () => {
    const exp = vi.spyOn(Math, 'exp');
    const ocean = await createFftOcean(gpu);
    const calls = () => {
      const count = exp.mock.calls.length;
      exp.mockClear();
      return count;
    };
    exp.mockClear();
    const first = fftOceanSlopeVariance(ocean);
    expect(calls(), 'the first call sums the cells').toBeGreaterThan(65536);
    expect(fftOceanSlopeVariance(ocean)).toBe(first);
    fftOceanSlopeVariance(ocean, { height: 3 });
    expect(calls(), 'the second call and another height use the cache').toBe(0);
    const changes: [string, Parameters<FftOcean['set']>[0]][] = [
      ['windDirection', { windDirection: [0, 1] }],
      ['windSpeed', { windSpeed: 10 }],
      ['amplitude', { amplitude: 5 }],
      ['patchSize', { patchSize: 120 }],
      ['band', { band: [0.2, 3] }],
      ['smallWaveCutoff', { smallWaveCutoff: 0.1 }],
    ];
    let previous = first;
    for (const [name, change] of changes) {
      ocean.set(change);
      const value = fftOceanSlopeVariance(ocean);
      expect(calls(), `after set({ ${name} }) the sum is redone`).toBeGreaterThan(0);
      expect(value, `set({ ${name} }) changes the variance`).not.toBe(previous);
      previous = value;
    }
    ocean.set({ windSpeed: 10 }); // the same value again: nothing changed
    fftOceanSlopeVariance(ocean);
    expect(calls(), 'a set that changes nothing keeps the cache').toBe(0);
    exp.mockRestore();
    ocean.dispose();
  });

  it('after set the value is the one of a fresh ocean made with the new options, for one field and for the cascades', async () => {
    const ocean = await createFftOcean(gpu);
    fftOceanSlopeVariance(ocean);
    const options = { windDirection: [0.3, -1] as [number, number], windSpeed: 15, amplitude: 2, patchSize: 120, band: [0.1, 4] as [number, number], smallWaveCutoff: 0.05 };
    ocean.set(options);
    const fresh = await createFftOcean(gpu, options);
    expect(fftOceanSlopeVariance(ocean)).toBe(fftOceanSlopeVariance(fresh));
    fresh.dispose();
    ocean.dispose();

    const sea = await createFftOceanCascades(gpu);
    const before = fftOceanCascadesSlopeVariance(sea);
    sea.set({ patchSizes: [300, 60, 12], windSpeed: 15, smallWaveCutoff: 0.03 });
    const after = fftOceanCascadesSlopeVariance(sea);
    const other = await createFftOceanCascades(gpu, { patchSizes: [300, 60, 12], windSpeed: 15, smallWaveCutoff: 0.03 });
    expect(after).toEqual(fftOceanCascadesSlopeVariance(other));
    expect(after).not.toEqual(before);
    sea.dispose();
    other.dispose();
  });

  it('follows the patch sizes of the cascades when the default cutoff follows them', async () => {
    const sea = await createFftOceanCascades(gpu);
    sea.set({ patchSizes: [265, 43, 14] });
    const other = await createFftOceanCascades(gpu, { patchSizes: [265, 43, 14] });
    expect(fftOceanCascadesSlopeVariance(sea)).toEqual(fftOceanCascadesSlopeVariance(other));
    sea.dispose();
    other.dispose();
  });

  it('still answers after dispose', async () => {
    const sea = await createFftOceanCascades(gpu, EXAMPLE_SEA);
    const live = fftOceanCascadesSlopeVariance(sea);
    const field = sea.cascades[1];
    const liveField = fftOceanSlopeVariance(field);
    sea.dispose();
    expect(fftOceanCascadesSlopeVariance(sea)).toEqual(live);
    expect(fftOceanSlopeVariance(field)).toBe(liveField);
  });

  it('throws a TypeError for an object createFftOcean did not make, and a RangeError for a height that is not finite', async () => {
    const message = 'fft-ocean: fftOceanSlopeVariance needs an object made by createFftOcean.';
    const ocean = await createFftOcean(gpu);
    const lookalike = { texture: ocean.texture, sampler: ocean.sampler, patchSize: 265, resolution: 256, encode() {}, set() {}, dispose() {} } as unknown as FftOcean;
    expect(() => fftOceanSlopeVariance(lookalike)).toThrow(new TypeError(message));
    expect(() => fftOceanSlopeVariance({} as FftOcean)).toThrow(TypeError);
    expect(() => fftOceanSlopeVariance(null as unknown as FftOcean)).toThrow(TypeError);
    expect(() => fftOceanCascadesSlopeVariance({ cascades: [lookalike, lookalike, lookalike] } as unknown as FftOceanCascades)).toThrow(new TypeError(message));
    expect(() => fftOceanCascadesSlopeVariance({} as FftOceanCascades)).toThrow(TypeError);
    for (const height of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => fftOceanSlopeVariance(ocean, { height })).toThrow(RangeError);
      expect(() => fftOceanSlopeVariance(ocean, { height })).toThrow(/^fft-ocean: height /);
    }
    const sea = await createFftOceanCascades(gpu);
    expect(() => fftOceanCascadesSlopeVariance(sea, { height: Number.NaN })).toThrow(/^fft-ocean: height /);
    ocean.dispose();
    sea.dispose();
  });

  it('hardly depends on the wind speed except in field 0: Phillips slopes are spread evenly over log k', async () => {
    const slow = await createFftOceanCascades(gpu, { windSpeed: 12 });
    const fast = await createFftOceanCascades(gpu, { windSpeed: 24 });
    const a = fftOceanCascadesSlopeVariance(slow);
    const b = fftOceanCascadesSlopeVariance(fast);
    console.info(`fft-ocean slope variance, default cascades, wind 12 against 24: ${a.map((v) => v.toFixed(5)).join(', ')} against ${b.map((v) => v.toFixed(5)).join(', ')}`);
    expect(Math.abs(a[1] / b[1] - 1)).toBeLessThan(0.1);
    expect(Math.abs(a[2] / b[2] - 1)).toBeLessThan(0.1);
    slow.dispose();
    fast.dispose();
  });

  it('equals the contract\'s sum written out with the reference\'s spectrum, P(-k) taken at the true -k also for the cells whose mirror is off the grid', async () => {
    // A band that holds only the outermost cells (|k| from 0.96 of the edge of the grid), where the first row and column
    // (x = 0 or z = 0, k = -128 cells, whose mirror +128 is not on the grid) are a large part of what is summed.
    const patch = 20;
    const edge = (2 * Math.PI * 128) / patch;
    const cases: { name: string; options: ReferenceOptions }[] = [
      { name: 'edge band, cutoff 0', options: { windDirection: DEFAULT_WIND, windSpeed: 12, amplitude: 4, patchSize: patch, band: [0.96 * edge, Number.POSITIVE_INFINITY], smallWaveCutoff: 0 } },
      { name: 'edge band, other wind, cutoff 0', options: { windDirection: [0.3, -1], windSpeed: 7, amplitude: 1, patchSize: patch, band: [0.96 * edge, Number.POSITIVE_INFINITY], smallWaveCutoff: 0 } },
      { name: 'whole grid, cutoff 0', options: { windDirection: DEFAULT_WIND, windSpeed: 24, amplitude: 4, patchSize: 100, smallWaveCutoff: 0 } },
    ];
    for (const { name, options } of cases) {
      let sum = 0;
      for (let z = 0; z < GRID; z++) {
        for (let x = 0; x < GRID; x++) {
          const [kx, kz] = waveVector(x, z, options.patchSize);
          sum += 0.5 * (kx * kx + kz * kz) * (referencePhillips(kx, kz, options) + referencePhillips(-kx, -kz, options));
        }
      }
      const wanted = (34 * 34 * sum) / GRID ** 4;
      const ocean = await createFftOcean(gpu, options);
      const got = fftOceanSlopeVariance(ocean, { height: 34 });
      console.info(`fft-ocean slope variance, ${name}: ${got.toExponential(6)} against ${wanted.toExponential(6)}`);
      expect(wanted, name).toBeGreaterThan(0);
      expect(Math.abs(got / wanted - 1), name).toBeLessThan(1e-9);
      ocean.dispose();
    }
  });

  it('is the expectation of the random numbers: the mean over seeds 0..63 of the reference spectrum sum is within 4 standard errors', async () => {
    const SEEDS = 64;
    const HEIGHT = 34;
    const sea = await createFftOceanCascades(gpu);
    const got = fftOceanCascadesSlopeVariance(sea, { height: HEIGHT });
    const plan = cascadePlan({ patchSizes: [265, 43, 7], windDirection: DEFAULT_WIND, windSpeed: 24, amplitude: 4 });
    const cells = GRID * GRID;
    plan.forEach((options: ReferenceOptions, field) => {
      // Per cell: |k|^2 and what its two Gaussians weigh. `h0(c)` uses the Gaussian of c, `h0m(c)` that of the mirror cell.
      const k2 = new Float64Array(cells);
      const p = new Float64Array(cells);
      const pMirror = new Float64Array(cells);
      const mirror = new Int32Array(cells);
      // The weight of each cell's Gaussian in the sum: |g|^2 is exponential, so N_eff = (sum w)^2 / sum w^2.
      const gaussWeight = new Float64Array(cells);
      for (let z = 0; z < GRID; z++) {
        for (let x = 0; x < GRID; x++) {
          const c = z * GRID + x;
          const [kx, kz] = waveVector(x, z, options.patchSize);
          k2[c] = kx * kx + kz * kz;
          p[c] = referencePhillips(kx, kz, options);
          pMirror[c] = referencePhillips(-kx, -kz, options);
          mirror[c] = ((GRID - z) % GRID) * GRID + ((GRID - x) % GRID);
        }
      }
      for (let c = 0; c < cells; c++) {
        gaussWeight[c]! += 0.5 * k2[c]! * (p[c]! / 2);
        gaussWeight[mirror[c]!]! += 0.5 * k2[c]! * (pMirror[c]! / 2);
      }
      let sumW = 0;
      let sumW2 = 0;
      for (let c = 0; c < cells; c++) {
        sumW += gaussWeight[c]!;
        sumW2 += gaussWeight[c]! ** 2;
      }
      const nEff = (sumW * sumW) / sumW2;
      const active = [] as number[];
      for (let c = 0; c < cells; c++) if (gaussWeight[c]! > 0 || p[c]! > 0 || pMirror[c]! > 0) active.push(c);
      let total = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        let sum = 0;
        for (const c of active) {
          const x = c % GRID;
          const z = (c - x) / GRID;
          const g = referenceGauss(x, z, seed);
          const m = mirror[c]!;
          const gm = referenceGauss(m % GRID, Math.floor(m / GRID), seed);
          // |h0|^2 + |h0m|^2 of the reference spectrum, h0 = sqrt(P / 2) g.
          sum += 0.5 * k2[c]! * ((p[c]! / 2) * (g[0] ** 2 + g[1] ** 2) + (pMirror[c]! / 2) * (gm[0] ** 2 + gm[1] ** 2));
        }
        total += (HEIGHT * HEIGHT * sum) / GRID ** 4;
      }
      const mean = total / SEEDS;
      const tolerance = 4 / Math.sqrt(SEEDS * nEff);
      const relative = mean / got[field]! - 1;
      console.info(`fft-ocean slope variance, default cascade ${field}: formula ${got[field]!.toExponential(4)}, mean of ${SEEDS} seeds ${mean.toExponential(4)}, N_eff ${nEff.toFixed(0)}, difference ${(relative * 100).toFixed(2)} %, tolerance ${(tolerance * 100).toFixed(2)} %`);
      expect(Math.abs(relative), `cascade ${field}`).toBeLessThan(tolerance);
    });
    sea.dispose();
  }, 120_000);
});

describe('fftOceanCascadesLostVarianceCpu', () => {
  it('gives the worked values of the contract', () => {
    expect(fftOceanCascadesLostVarianceCpu([0.004, 0.006, 0.0065], [1, 0.5, 0])).toBeCloseTo(0.011, 12);
    expect(fftOceanCascadesLostVarianceCpu([0.004, 0.006, 0.0065], [1.5, 0.5, 0])).toBeCloseTo(0.011, 12);
    expect(fftOceanCascadesLostVarianceCpu([0.004, 0.006, 0.0065], [-2, 1, 1])).toBeCloseTo(0.004, 12);
  });

  it('is 0 when every field is drawn in full, the whole variance when none is, and never negative', () => {
    const variance: [number, number, number] = [0.004, 0.006, 0.0065];
    expect(fftOceanCascadesLostVarianceCpu(variance, [1, 1, 1])).toBe(0);
    expect(fftOceanCascadesLostVarianceCpu(variance, [0, 0, 0])).toBeCloseTo(0.0165, 12);
    expect(fftOceanCascadesLostVarianceCpu(variance, [7, 1.0001, 3])).toBe(0);
    for (const weights of [[0.2, 0.9, 0.4], [-1, 2, 0.5]] as [number, number, number][]) {
      expect(fftOceanCascadesLostVarianceCpu(variance, weights)).toBeGreaterThanOrEqual(0);
    }
  });

  it('counts the squared weight: the energy of a wave drawn at a fraction f is f^2', () => {
    // 1 - 0.5^2 = 0.75, not 0.5 (1 - w) and not 0.25 ((1 - w)^2).
    expect(fftOceanCascadesLostVarianceCpu([1, 0, 0], [0.5, 0, 0])).toBeCloseTo(0.75, 12);
    expect(fftOceanCascadesLostVarianceCpu([0, 2, 0], [0, 0.25, 0])).toBeCloseTo(2 * (1 - 0.0625), 12);
  });
});
