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

import { createFftOcean, fftOceanSurfaceUniform, type FftOcean } from './fft-ocean';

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
