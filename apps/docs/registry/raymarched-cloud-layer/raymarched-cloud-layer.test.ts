import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frame, getMockGPUDeviceInstrumentation, init } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The primitive imports `compute`, `effect`, `sampler`, `target` and `texture` from 'vgpu'. Wrap them so the
// tests can prove what it does with them: it never calls `frame()` or `frameLoop()` (the experience
// owns the frame), never calls a standalone `dispatch()` or `draw()` (those submit on their own), and
// releases everything it creates. (The tests import from 'vgpu/mock', a separate module id, so their
// own frames are not counted.)
//
// The wrapper also records every kernel and effect with its label and the bindings it was given (at
// creation and through `set`), so the tests can tell what each dispatch and pass receives.
const spies = vi.hoisted(() => ({
  frame: vi.fn(),
  frameLoop: vi.fn(),
  dispatch: vi.fn(),
  draw: vi.fn(),
  records: new WeakMap<object, { label: string; bindings: Record<string, unknown>; disposed: boolean }>(),
  /** Every kernel and effect made, to check that dispose releases them. */
  passes: [] as { label: string; disposed: boolean }[],
  targets: [] as { label: string; destroyed: boolean }[],
  textures: [] as { label: string; destroyed: boolean }[],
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
  /** Records label and bindings; counts the standalone submit methods; notes dispose. */
  const track = <T extends { set(values: never): unknown; dispose(): void }>(
    created: T,
    label: string,
    set: unknown,
    standalone: string,
  ): T => {
    const record = { label, bindings: {} as Record<string, unknown>, disposed: false };
    merge(record.bindings, (set ?? {}) as Record<string, unknown>);
    spies.records.set(created, record);
    spies.passes.push(record);
    const originalSet = created.set.bind(created) as (values: unknown) => unknown;
    (created as { set: unknown }).set = (values: unknown) => {
      merge(record.bindings, values as Record<string, unknown>);
      return originalSet(values);
    };
    const originalDispose = created.dispose.bind(created);
    (created as { dispose: unknown }).dispose = () => {
      record.disposed = true;
      originalDispose();
    };
    const wrapped = created as unknown as Record<string, (...args: unknown[]) => unknown>;
    const originalStandalone = wrapped[standalone]!.bind(created);
    wrapped[standalone] = (...args: unknown[]) => {
      (standalone === 'dispatch' ? spies.dispatch : spies.draw)(...args);
      return originalStandalone(...args);
    };
    return created;
  };
  const recordingCompute: typeof original.compute = (gpu, shader, opts) =>
    track(original.compute(gpu, shader, opts), opts?.label ?? '', opts?.set, 'dispatch');
  const recordingEffect: typeof original.effect = (gpu, shader, opts) =>
    track(original.effect(gpu, shader, opts), opts?.label ?? '', opts?.set, 'draw');
  const recordingTarget: typeof original.target = (gpu, opts) => {
    const created = original.target(gpu, opts);
    const entry = { label: opts?.label ?? '', destroyed: false };
    spies.targets.push(entry);
    for (const texture of created.colors) texture.onDestroy(() => void (entry.destroyed = true));
    return created;
  };
  const recordingTexture: typeof original.texture = (gpu, opts) => {
    const created = original.texture(gpu, opts);
    const entry = { label: opts.label ?? '', destroyed: false };
    spies.textures.push(entry);
    created.onDestroy(() => void (entry.destroyed = true));
    return created;
  };
  return {
    ...original,
    target: recordingTarget,
    texture: recordingTexture,
    compute: recordingCompute,
    effect: recordingEffect,
    frame: spies.frame,
    frameLoop: spies.frameLoop,
  };
});

import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import type { SkyViewLut } from '../sky-view-lut/sky-view-lut';
import { createRaymarchedCloudLayer } from './raymarched-cloud-layer';
import type {
  RaymarchedCloudLayer,
  RaymarchedCloudLayerCamera,
  RaymarchedCloudLayerLayerValue,
  RaymarchedCloudLayerOptions,
  RaymarchedCloudLayerRayValue,
} from './raymarched-cloud-layer';

type Gpu = Awaited<ReturnType<typeof init>>;

interface RecordedDispatch {
  label: string;
  workgroups: [number, number, number];
  /** The bindings of the kernel at the moment of the dispatch. */
  bindings: Record<string, unknown>;
}

type RecordedPass =
  | { kind: 'compute'; label: string; dispatches: RecordedDispatch[] }
  | { kind: 'render'; target: Target; clear: unknown; label: string; bindings: Record<string, unknown> };

/** Copies the uniform values, keeps every other value (a texture, a sampler) by identity. */
function snapshot(bindings: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  const uniforms = new Set(['layer', 'ray', 'sky']);
  for (const [key, value] of Object.entries(bindings)) copy[key] = uniforms.has(key) ? structuredClone(value) : value;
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
    pass(first: Target | { target: Target; clear?: unknown }, body: object) {
      const record = spies.records.get(body);
      const options = 'target' in first ? first : { target: first, clear: undefined };
      passes.push({
        kind: 'render',
        target: options.target,
        clear: options.clear,
        label: record?.label ?? '',
        bindings: snapshot(record?.bindings ?? {}),
      });
    },
  };
  return { frame: recorder as unknown as Frame, passes };
}

/** Identity of two GPU resources. A failed `toBe` on them prints the whole mock object graph, which is very slow. */
const same = (actual: unknown, expected: unknown, what: string) => expect(Object.is(actual, expected), what).toBe(true);
const different = (actual: unknown, expected: unknown, what: string) => expect(Object.is(actual, expected), what).toBe(false);

const SHAPE = 'raymarched-cloud-layer-shape-noise';
const DETAIL = 'raymarched-cloud-layer-detail-noise';
const WEATHER = 'raymarched-cloud-layer-weather-map';
const CURL = 'raymarched-cloud-layer-curl-noise';
const MARCH = 'raymarched-cloud-layer-march';
const NOISE = [SHAPE, DETAIL, WEATHER, CURL];

const SUN: [number, number, number] = [0.3, 0.4, 0.5];
const CAMERA: RaymarchedCloudLayerCamera = {
  position: [12.5, 4, -30],
  rayForward: [0.1, 0.2, -0.97],
  rayRight: [1.1, 0, 0.1],
  rayUp: [0, 0.6, 0.12],
};
const OUTPUT: [number, number] = [1280, 720];

let gpu: Gpu;
let sky: SkyViewLut;

beforeEach(async () => {
  gpu = await init();
  sky = await createSkyViewLut(gpu, { sunDirection: SUN, altitude: 4 });
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
  spies.dispatch.mockClear();
  spies.draw.mockClear();
  // The sky's own passes and targets are not the item's: count only what the item makes.
  spies.passes.length = 0;
  spies.targets.length = 0;
  spies.textures.length = 0;
});

afterEach(() => {
  sky.dispose();
  gpu.dispose();
});

async function create(options: Partial<RaymarchedCloudLayerOptions> = {}): Promise<RaymarchedCloudLayer> {
  return createRaymarchedCloudLayer(gpu, { sky, size: OUTPUT, ...options });
}

/** The passes of one encode into a fresh recording frame. */
const encodeOnce = (
  clouds: RaymarchedCloudLayer,
  values: { time?: number; camera?: Partial<RaymarchedCloudLayerCamera> } = {},
): RecordedPass[] => {
  const { frame: recorder, passes } = recordingFrame();
  clouds.encode(recorder, { time: values.time ?? 0, camera: { ...CAMERA, ...values.camera } });
  return passes;
};
const order = (passes: RecordedPass[]) => passes.map((pass) => pass.label);

/** An item as a caller has it after its first frame: the next encode is the march only. */
async function createEncoded(options: Partial<RaymarchedCloudLayerOptions> = {}): Promise<RaymarchedCloudLayer> {
  const clouds = await create(options);
  encodeOnce(clouds);
  return clouds;
}

const marchOf = (passes: RecordedPass[]) => passes.find((pass) => pass.label === MARCH) as Extract<RecordedPass, { kind: 'render' }>;
const layerOf = (passes: RecordedPass[]) => marchOf(passes).bindings.layer as RaymarchedCloudLayerLayerValue;
const rayOf = (passes: RecordedPass[]) => marchOf(passes).bindings.ray as RaymarchedCloudLayerRayValue;

describe('createRaymarchedCloudLayer: construction', () => {
  it('is async, and all five pipelines are compiled when it resolves', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const renderBefore = instrumentation?.calls.createRenderPipelineAsync ?? 0;
    const computeBefore = instrumentation?.calls.createComputePipelineAsync ?? 0;
    const pending = create();
    expect(pending).toBeInstanceOf(Promise);
    const clouds = await pending;
    // One pipeline per pass, created while the factory was waiting, not on the first encode.
    expect(instrumentation!.calls.createRenderPipelineAsync - renderBefore).toBe(1);
    expect(instrumentation!.calls.createComputePipelineAsync - computeBefore).toBe(4);
    const render = instrumentation?.calls.createRenderPipeline;
    const computePipelines = instrumentation?.calls.createComputePipeline;
    // In a real frame, which does reach the device: the first encode creates no pipeline.
    frame(gpu, (current) => clouds.encode(current as unknown as Frame, { time: 0, camera: CAMERA }));
    expect(instrumentation?.calls.createRenderPipeline).toBe(render);
    expect(instrumentation?.calls.createComputePipeline).toBe(computePipelines);
    expect(instrumentation!.calls.createRenderPipelineAsync - renderBefore).toBe(1);
    expect(instrumentation!.calls.createComputePipelineAsync - computeBefore).toBe(4);
    clouds.dispose();
  });

  it('encodes and submits nothing when it is created', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const encoders = instrumentation!.calls.createCommandEncoder;
    const clouds = await create();
    // No command encoder: nothing was encoded, so nothing can have been submitted.
    expect(instrumentation!.calls.createCommandEncoder).toBe(encoders);
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    clouds.dispose();
  });

  it('makes four rgba8unorm noise textures that a kernel writes and the march samples, and one rgba16float view', async () => {
    const descriptors: GPUTextureDescriptor[] = [];
    const createTexture = gpu.gpu.createTexture.bind(gpu.gpu);
    vi.spyOn(gpu.gpu, 'createTexture').mockImplementation((descriptor) => {
      descriptors.push(descriptor);
      return createTexture(descriptor);
    });
    const clouds = await create();
    const TEXTURE_BINDING = 0x04;
    const STORAGE_BINDING = 0x08;
    const dims = (descriptor: GPUTextureDescriptor) => {
      const size = descriptor.size as number[] | GPUExtent3DDict;
      const [width, height, depth] = Array.isArray(size) ? size : [size.width, size.height ?? 1, size.depthOrArrayLayers ?? 1];
      return [descriptor.dimension ?? '2d', width, height ?? 1, depth ?? 1];
    };
    const noise = descriptors.filter((descriptor) => (descriptor.usage & STORAGE_BINDING) !== 0);
    expect(noise.map(dims)).toEqual([
      ['3d', 128, 128, 128],
      ['3d', 32, 32, 32],
      ['2d', 1024, 1024, 1],
      ['2d', 128, 128, 1],
    ]);
    for (const descriptor of noise) {
      expect(descriptor.format).toBe('rgba8unorm');
      expect(descriptor.usage & TEXTURE_BINDING).toBeTruthy();
    }
    expect(spies.textures).toHaveLength(4);
    expect(spies.targets).toHaveLength(1);
    expect(clouds.view.format).toBe('rgba16float');
    expect([...clouds.view.size]).toEqual([640, 360]);
    expect(clouds.sampler).toBeDefined();
    clouds.dispose();
  });

  it('keeps the same view and sampler for the life of the item', async () => {
    const clouds = await create();
    const resources = [clouds.view, clouds.sampler];
    encodeOnce(clouds);
    clouds.set({ coverage: 0.9, seed: 3 });
    clouds.resize([800, 600], 3);
    encodeOnce(clouds);
    same(clouds.sampler, resources[1], 'sampler');
    same(clouds.view, resources[0], 'view');
    clouds.dispose();
  });

  it('rejects when a compute pipeline fails to compile, after releasing everything it made', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createComputePipelineAsync').mockRejectedValue(new Error('compile failed'));
    await expect(create()).rejects.toThrow(/compilation failed/);
    failing.mockRestore();
    expect(spies.textures).toHaveLength(4);
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.targets).toHaveLength(1);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes).toHaveLength(5);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
  });

  it('rejects when the march fails to compile, after releasing everything it made', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createRenderPipelineAsync').mockRejectedValue(new Error('render compile failed'));
    await expect(create()).rejects.toThrow(/compilation failed/);
    failing.mockRestore();
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
    expect(spies.textures).toHaveLength(4);
  });

  it('rethrows the original error of the compile', async () => {
    const original = new Error('the very same error');
    const failing = vi.spyOn(gpu.gpu, 'createRenderPipelineAsync').mockRejectedValue(original);
    const caught = await create().then(
      () => undefined,
      (error: unknown) => error,
    );
    failing.mockRestore();
    // vgpu reports a failed compile as one error that carries the original as its `cause`.
    expect((caught as Error).message).toMatch(/compilation failed/);
    expect((caught as { cause?: unknown }).cause).toBe(original);
  });
});

describe('validation', () => {
  const messageOf = (run: () => unknown): string => {
    try {
      run();
    } catch (error) {
      expect(error).toBeInstanceOf(RangeError);
      return (error as RangeError).message;
    }
    throw new Error('did not throw');
  };

  const BAD_VALUES: [field: 'coverage' | 'detail' | 'type' | 'seed' | 'renderScale', value: number][] = [
    ['coverage', -0.1],
    ['coverage', 1.5],
    ['coverage', Number.NaN],
    ['coverage', Number.POSITIVE_INFINITY],
    ['detail', -1],
    ['detail', 2.5],
    ['detail', Number.NaN],
    ['type', -1.5],
    ['type', 1.01],
    ['type', Number.NaN],
    ['seed', Number.NaN],
    ['seed', Number.POSITIVE_INFINITY],
    ['seed', Number.NEGATIVE_INFINITY],
    ['renderScale', 0],
    ['renderScale', 5],
    ['renderScale', 1.5],
    ['renderScale', Number.NaN],
  ];

  it.each(BAD_VALUES)('creation rejects %s = %s with a RangeError that names the field and the value, creating nothing', async (field, value) => {
    const message = await createRaymarchedCloudLayer(gpu, { sky, size: OUTPUT, [field]: value }).then(
      () => 'resolved',
      (error: unknown) => {
        expect(error).toBeInstanceOf(RangeError);
        return (error as RangeError).message;
      },
    );
    expect(message.startsWith('raymarched-cloud-layer: ')).toBe(true);
    expect(message).toContain(field);
    expect(message).toContain(String(value));
    expect(spies.textures).toHaveLength(0);
    expect(spies.targets).toHaveLength(0);
    expect(spies.passes).toHaveLength(0);
  });

  it.each(BAD_VALUES.filter(([field]) => field !== 'renderScale'))('set rejects %s = %s and changes nothing', async (field, value) => {
    const clouds = await createEncoded({ coverage: 0.6, detail: 1.2, type: 0.4, seed: 5 });
    const message = messageOf(() => clouds.set({ [field]: value }));
    expect(message.startsWith('raymarched-cloud-layer: ')).toBe(true);
    expect(message).toContain(field);
    expect(message).toContain(String(value));
    const layer = layerOf(encodeOnce(clouds));
    expect([layer.coverage, layer.detailStrength, layer.typeBias, layer.seed]).toEqual([0.6, 1.2, 0.2, 5]);
    clouds.dispose();
  });

  it('a set with one bad value among good ones applies none of them', async () => {
    const clouds = await createEncoded();
    expect(() => clouds.set({ coverage: 0.9, detail: 0.5, type: 1, seed: Number.NaN })).toThrow(RangeError);
    const layer = layerOf(encodeOnce(clouds));
    expect([layer.coverage, layer.detailStrength, layer.curlStrength, layer.typeBias, layer.seed]).toEqual([0.45, 1, 0.25, 0, 0]);
    clouds.dispose();
  });

  it('accepts the ends of every range', async () => {
    const clouds = await createEncoded({ coverage: 0, detail: 0, type: -1, seed: -1e6, renderScale: 1 });
    expect(() => clouds.set({ coverage: 1, detail: 2, type: 1, seed: 1e6 })).not.toThrow();
    expect([...clouds.view.size]).toEqual([1280, 720]);
    clouds.dispose();
  });

  it.each([
    [[0, 720]],
    [[1280, 0]],
    [[1280.5, 720]],
    [[1280]],
    [[1280, 720, 1]],
    [[Number.NaN, 720]],
    [[-4, 720]],
  ] as [number[]][])('creation rejects size %j', async (size) => {
    const message = await createRaymarchedCloudLayer(gpu, { sky, size: size as unknown as [number, number] }).then(
      () => 'resolved',
      (error: unknown) => {
        expect(error).toBeInstanceOf(RangeError);
        return (error as RangeError).message;
      },
    );
    expect(message.startsWith('raymarched-cloud-layer: ')).toBe(true);
    expect(message).toContain('size');
    expect(spies.textures).toHaveLength(0);
  });

  it('creation rejects a size above the largest 2D texture of the device', async () => {
    const max = gpu.device.limits.maxTextureDimension2D;
    await expect(createRaymarchedCloudLayer(gpu, { sky, size: [max + 1, 100] })).rejects.toThrow(/raymarched-cloud-layer: size/);
    await expect(createRaymarchedCloudLayer(gpu, { sky, size: [100, max + 1] })).rejects.toThrow(RangeError);
    expect(spies.textures).toHaveLength(0);
  });

  it('creation lets the error of a sky that is not from createSkyViewLut through, creating nothing', async () => {
    await expect(createRaymarchedCloudLayer(gpu, { sky: {} as SkyViewLut, size: OUTPUT })).rejects.toThrow(/createSkyViewLut/);
    await expect(createRaymarchedCloudLayer(gpu, { size: OUTPUT } as unknown as RaymarchedCloudLayerOptions)).rejects.toThrow();
    expect(spies.textures).toHaveLength(0);
    expect(spies.targets).toHaveLength(0);
  });

  it('resize rejects a bad size or a bad renderScale and keeps both the size and the scale', async () => {
    const clouds = await create();
    for (const call of [
      () => clouds.resize([0, 100]),
      () => clouds.resize([100.5, 100]),
      () => clouds.resize([100] as unknown as [number, number]),
      () => clouds.resize([gpu.device.limits.maxTextureDimension2D + 1, 100]),
      () => clouds.resize([100, 100], 0),
      () => clouds.resize([100, 100], 5),
      () => clouds.resize([100, 100], 2.5),
      () => clouds.resize([100, 100], Number.NaN),
    ]) {
      const message = messageOf(call);
      expect(message.startsWith('raymarched-cloud-layer: ')).toBe(true);
      expect(message).toMatch(/size|renderScale/);
    }
    expect([...clouds.view.size]).toEqual([640, 360]);
    clouds.resize([100, 100]);
    expect([...clouds.view.size]).toEqual([50, 50]);
    clouds.dispose();
  });

  it('encode rejects a time that is not finite, with nothing encoded and the first encode still to come', async () => {
    const clouds = await create();
    for (const time of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const { frame: recorder, passes } = recordingFrame();
      expect(() => clouds.encode(recorder, { time, camera: CAMERA })).toThrow(RangeError);
      expect(() => clouds.encode(recorder, { time, camera: CAMERA })).toThrow(/raymarched-cloud-layer: time/);
      expect(passes).toEqual([]);
    }
    // The noise was not marked as made, and the frame that failed is not marked as encoded.
    expect(order(encodeOnce(clouds))).toEqual([...NOISE, MARCH]);
    clouds.dispose();
  });

  it('encode rejects a camera number that is not finite, whichever of the twelve it is', async () => {
    const clouds = await create();
    const fields = ['position', 'rayForward', 'rayRight', 'rayUp'] as const;
    for (const field of fields) {
      for (let index = 0; index < 3; index++) {
        for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
          const vector = [...CAMERA[field]] as [number, number, number];
          vector[index] = bad;
          const { frame: recorder, passes } = recordingFrame();
          const message = messageOf(() => clouds.encode(recorder, { time: 1, camera: { ...CAMERA, [field]: vector } }));
          expect(message).toContain(`camera.${field}`);
          expect(passes).toEqual([]);
        }
      }
    }
    expect(order(encodeOnce(clouds))).toEqual([...NOISE, MARCH]);
    clouds.dispose();
  });

  it('encode rejects a zero rayForward, but draws with a zero rayRight', async () => {
    const clouds = await create();
    const { frame: recorder, passes } = recordingFrame();
    const message = messageOf(() => clouds.encode(recorder, { time: 0, camera: { ...CAMERA, rayForward: [0, 0, 0] } }));
    expect(message).toContain('rayForward');
    expect(passes).toEqual([]);
    expect(() => encodeOnce(clouds, { camera: { rayRight: [0, 0, 0] } })).not.toThrow();
    clouds.dispose();
  });
});

describe('encode: the passes of each frame', () => {
  it('first call: four compute passes, then one render pass, in this order', async () => {
    const clouds = await create();
    const passes = encodeOnce(clouds);
    expect(passes.map((pass) => pass.kind)).toEqual(['compute', 'compute', 'compute', 'compute', 'render']);
    expect(order(passes)).toEqual([SHAPE, DETAIL, WEATHER, CURL, MARCH]);
    const compute = passes.slice(0, 4) as Extract<RecordedPass, { kind: 'compute' }>[];
    // Workgroups of 4^3, 4^3, 8^2 and 8^2 cover 128^3, 32^3, 1024^2 and 128^2 texels.
    expect(compute.map((pass) => pass.dispatches.map((d) => [d.label, d.workgroups]))).toEqual([
      [[SHAPE, [32, 32, 32]]],
      [[DETAIL, [8, 8, 8]]],
      [[WEATHER, [128, 128, 1]]],
      [[CURL, [16, 16, 1]]],
    ]);
    const march = marchOf(passes);
    same(march.target, clouds.view, 'march target');
    expect(march.clear).toEqual([0, 0, 0, 1]);
    clouds.dispose();
  });

  it('every later call, in the next frame: the render pass only', async () => {
    const clouds = await createEncoded();
    for (let index = 0; index < 3; index++) {
      const passes = encodeOnce(clouds, { time: index });
      expect(passes.map((pass) => pass.kind)).toEqual(['render']);
      expect(order(passes)).toEqual([MARCH]);
    }
    clouds.dispose();
  });

  it('a parameter change adds no pass: no history, nothing to rebuild', async () => {
    const clouds = await createEncoded();
    clouds.set({ coverage: 0.9, detail: 0.1, type: 1, seed: 40 });
    expect(order(encodeOnce(clouds))).toEqual([MARCH]);
    clouds.resize([640, 360], 1);
    expect(order(encodeOnce(clouds))).toEqual([MARCH]);
    clouds.dispose();
  });

  it('wires the noise by identity: each kernel writes the texture the march samples', async () => {
    const clouds = await create();
    const passes = encodeOnce(clouds);
    const kernels = (passes.slice(0, 4) as Extract<RecordedPass, { kind: 'compute' }>[]).map((pass) => pass.dispatches[0]!.bindings);
    const bindings = marchOf(passes).bindings;
    expect(Object.keys(kernels[0]!)).toEqual(['shapeNoise']);
    expect(Object.keys(kernels[1]!)).toEqual(['detailNoise']);
    expect(Object.keys(kernels[2]!)).toEqual(['weatherMap']);
    expect(Object.keys(kernels[3]!)).toEqual(['curlNoise']);
    // One binding at a time: a swap of two textures must not pass.
    same(bindings.shapeNoise, kernels[0]!.shapeNoise, 'shapeNoise');
    same(bindings.detailNoise, kernels[1]!.detailNoise, 'detailNoise');
    same(bindings.weatherMap, kernels[2]!.weatherMap, 'weatherMap');
    same(bindings.curlNoise, kernels[3]!.curlNoise, 'curlNoise');
    expect(new Set([bindings.shapeNoise, bindings.detailNoise, bindings.weatherMap, bindings.curlNoise]).size).toBe(4);
    clouds.dispose();
  });

  it("wires the march to the sky's tables and sampler by identity", async () => {
    const clouds = await createEncoded();
    const bindings = marchOf(encodeOnce(clouds)).bindings;
    expect(Object.keys(bindings).sort()).toEqual(
      [
        'curlNoise',
        'detailNoise',
        'layer',
        'noiseSampler',
        'ray',
        'shapeNoise',
        'sky',
        'skySampler',
        'skyView',
        'transmittance',
        'weatherMap',
      ].sort(),
    );
    same(bindings.transmittance, sky.transmittance, 'transmittance');
    same(bindings.skyView, sky.skyView, 'skyView');
    same(bindings.skySampler, sky.sampler, 'skySampler');
    // The noise has its own repeating sampler, not the clamping one of the sky or of the view.
    different(bindings.noiseSampler, sky.sampler, 'noiseSampler is not the sky sampler');
    different(bindings.noiseSampler, clouds.sampler, 'noiseSampler is not the view sampler');
    clouds.dispose();
  });

  it('the march target is the view, and nothing else is drawn to', async () => {
    const clouds = await createEncoded();
    const passes = encodeOnce(clouds);
    expect(passes).toHaveLength(1);
    same(marchOf(passes).target, clouds.view, 'march target');
    clouds.dispose();
  });

  it('encode twice with the same frame throws, and the first encode stays whole', async () => {
    const clouds = await create();
    const { frame: recorder, passes } = recordingFrame();
    const values = { time: 0, camera: CAMERA };
    clouds.encode(recorder, values);
    expect(passes).toHaveLength(5);
    expect(() => clouds.encode(recorder, values)).toThrow(new Error('raymarched-cloud-layer: encode called twice in one frame.'));
    expect(passes).toHaveLength(5);
    // A new frame is fine.
    expect(order(encodeOnce(clouds))).toEqual([MARCH]);
    clouds.dispose();
  });

  it('a frame whose encode failed validation may be encoded again', async () => {
    const clouds = await create();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => clouds.encode(recorder, { time: Number.NaN, camera: CAMERA })).toThrow(RangeError);
    expect(() => clouds.encode(recorder, { time: 1, camera: CAMERA })).not.toThrow();
    expect(order(passes)).toEqual([...NOISE, MARCH]);
    clouds.dispose();
  });

  it('a sky that was disposed makes encode throw with nothing encoded', async () => {
    const clouds = await create();
    sky.dispose();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => clouds.encode(recorder, { time: 0, camera: CAMERA })).toThrow(/dispose/);
    expect(passes).toEqual([]);
    clouds.dispose();
  });

  it('never opens a frame and never submits on its own, in a real frame or in a recorded one', async () => {
    const clouds = await create();
    frame(gpu, (current) => clouds.encode(current as unknown as Frame, { time: 2, camera: CAMERA }));
    frame(gpu, (current) => clouds.encode(current as unknown as Frame, { time: 3, camera: CAMERA }));
    encodeOnce(clouds);
    clouds.set({ coverage: 0.8 });
    clouds.resize([300, 200]);
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    clouds.dispose();
  });

  it('the result of a frame does not depend on earlier calls: the same arguments give the same uniforms', async () => {
    const clouds = await createEncoded();
    const first = encodeOnce(clouds, { time: 77 });
    encodeOnce(clouds, { time: 5, camera: { position: [1000, 900, 1000] } });
    encodeOnce(clouds, { time: 9000 });
    const again = encodeOnce(clouds, { time: 77 });
    expect(layerOf(again)).toEqual(layerOf(first));
    expect(rayOf(again)).toEqual(rayOf(first));
    clouds.dispose();
  });
});

describe('the uniforms written', () => {
  it('layer: the fixed constants of the layer, the defaults of the options and wind = 0.03 time', async () => {
    const clouds = await createEncoded();
    const layer = layerOf(encodeOnce(clouds, { time: 100 }));
    expect(layer).toEqual({
      bottom: 1.6,
      top: 4.2,
      coverage: 0.45,
      density: 1,
      shapeScale: 7,
      detailScale: 1.1,
      weatherScale: 80,
      wind: expect.closeTo(3, 12),
      detailStrength: 1,
      groundRadius: 6360,
      curlStrength: 0.25,
      detailLodDistance: 32,
      typeBias: 0,
      seed: 0,
      offsetX: expect.closeTo(0.0125, 12),
      offsetZ: expect.closeTo(-0.03, 12),
    });
    clouds.dispose();
  });

  it('layer: wind = 0.03 time for several times, including a negative one and zero', async () => {
    const clouds = await createEncoded();
    for (const time of [0, 1, 100, 3600, -50, 0.5]) {
      expect(layerOf(encodeOnce(clouds, { time })).wind).toBeCloseTo(0.03 * time, 10);
    }
    clouds.dispose();
  });

  it('layer: typeBias = 0.5 type, curlStrength = 0.25 detail, detailStrength = detail, from set', async () => {
    const clouds = await createEncoded();
    clouds.set({ coverage: 0.8, detail: 1.6, type: -0.5, seed: 7.25 });
    const layer = layerOf(encodeOnce(clouds));
    expect(layer.coverage).toBe(0.8);
    expect(layer.detailStrength).toBeCloseTo(1.6, 6);
    expect(layer.curlStrength).toBeCloseTo(0.4, 6);
    expect(layer.typeBias).toBeCloseTo(-0.25, 6);
    expect(layer.seed).toBe(7.25);
    // The values given at creation reach the first frame too.
    const other = await create({ coverage: 0.2, detail: 0, type: 1, seed: -3 });
    const created = layerOf(encodeOnce(other));
    expect([created.coverage, created.detailStrength, created.curlStrength, created.typeBias, created.seed]).toEqual([0.2, 0, 0, 0.5, -3]);
    other.dispose();
    clouds.dispose();
  });

  it('set merges: a field left out keeps its value', async () => {
    const clouds = await createEncoded({ coverage: 0.7, type: 0.2 });
    clouds.set({ seed: 9 });
    clouds.set({});
    clouds.set({ detail: 0.5 });
    const layer = layerOf(encodeOnce(clouds));
    expect([layer.coverage, layer.typeBias, layer.seed, layer.detailStrength]).toEqual([0.7, expect.closeTo(0.1, 6), 9, 0.5]);
    clouds.dispose();
  });

  it('layer: the camera x and z, in metres, become offsetX and offsetZ in km', async () => {
    const clouds = await createEncoded();
    const layer = layerOf(encodeOnce(clouds, { camera: { position: [1500, 10, -2250] } }));
    expect(layer.offsetX).toBeCloseTo(1.5, 6);
    expect(layer.offsetZ).toBeCloseTo(-2.25, 6);
    clouds.dispose();
  });

  it("layer: groundRadius comes from the sky's medium, read again at every encode", async () => {
    const clouds = await createEncoded();
    expect(layerOf(encodeOnce(clouds)).groundRadius).toBe(6360);
    sky.set({ medium: { groundRadius: 6371, atmosphereRadius: 6471 } });
    const passes = encodeOnce(clouds, { camera: { position: [0, 20, 0] } });
    expect(layerOf(passes).groundRadius).toBe(6371);
    expect(rayOf(passes).origin[1]).toBeCloseTo(6371.02, 4);
    expect((marchOf(passes).bindings.sky as { groundRadius: number }).groundRadius).toBe(6371);
    clouds.dispose();
  });

  it('sky: the march gets the sky uniform of the moment', async () => {
    const clouds = await createEncoded();
    sky.set({ sunDirection: [0, 1, 0], sunIlluminance: [2, 3, 4] });
    const written = marchOf(encodeOnce(clouds)).bindings.sky;
    expect(written).toEqual(skyViewLutUniform(sky));
    expect((written as { sunIlluminance: number[] }).sunIlluminance).toEqual([2, 3, 4]);
    clouds.dispose();
  });

  it('ray: origin.y = groundRadius + max(y, 1) / 1000, x and z of the origin are 0', async () => {
    const clouds = await createEncoded();
    for (const y of [-5, 0, 0.4, 1, 4, 250, 2500]) {
      const origin = rayOf(encodeOnce(clouds, { camera: { position: [800, y, -600] } })).origin;
      expect(Math.fround(origin[1])).toBe(Math.fround(6360 + Math.max(y, 1) / 1000));
      expect(origin[0]).toBe(0);
      expect(origin[2]).toBe(0);
    }
    clouds.dispose();
  });

  it('ray: the three camera vectors pass through untouched, and size is the view, not the output', async () => {
    const clouds = await createEncoded();
    const ray = rayOf(encodeOnce(clouds));
    expect(ray.rayForward).toEqual([...CAMERA.rayForward]);
    expect(ray.rayRight).toEqual([...CAMERA.rayRight]);
    expect(ray.rayUp).toEqual([...CAMERA.rayUp]);
    expect(ray.size).toEqual([640, 360]);
    expect([ray._pad0, ray._pad1, ray._pad2, ray._pad3, ray._pad4]).toEqual([0, 0, 0, 0, [0, 0]]);
    clouds.dispose();
  });

  it('ray: a vector in the camera that is changed later by the caller does not change the written one', async () => {
    const clouds = await createEncoded();
    const forward: [number, number, number] = [0, 0, -1];
    const passes = encodeOnce(clouds, { camera: { rayForward: forward } });
    forward[2] = 5;
    expect(rayOf(passes).rayForward).toEqual([0, 0, -1]);
    clouds.dispose();
  });

  it('ray.size follows resize', async () => {
    const clouds = await createEncoded();
    clouds.resize([1366, 768]);
    expect(rayOf(encodeOnce(clouds)).size).toEqual([683, 384]);
    clouds.resize([1366, 768], 4);
    expect(rayOf(encodeOnce(clouds)).size).toEqual([342, 192]);
    clouds.dispose();
  });
});

describe('resize', () => {
  it('sizes the view by renderScale: 1366 x 768 at 2 is 683 x 384, at 3 is 455 x 256', async () => {
    const clouds = await create();
    const view = clouds.view;
    clouds.resize([1366, 768]);
    expect([...clouds.view.size]).toEqual([683, 384]);
    clouds.resize([1366, 768], 3);
    expect([...clouds.view.size]).toEqual([455, 256]);
    // The scale given once is kept.
    clouds.resize([1280, 720]);
    expect([...clouds.view.size]).toEqual([427, 240]);
    same(clouds.view, view, 'view');
    clouds.dispose();
  });

  it('set ignores a renderScale from a JavaScript caller: the scale only changes through resize', async () => {
    const clouds = await create({ size: [1366, 768] });
    (clouds.set as (values: Record<string, unknown>) => void)({ renderScale: 3, coverage: 0.7 });
    clouds.resize([1366, 768]);
    expect([...clouds.view.size]).toEqual([683, 384]);
    clouds.dispose();
  });

  it('rounds like Math.round and never goes under one texel', async () => {
    const clouds = await create();
    clouds.resize([3, 1]);
    expect([...clouds.view.size]).toEqual([2, 1]);
    clouds.resize([1, 1]);
    expect([...clouds.view.size]).toEqual([1, 1]);
    clouds.resize([1280, 720], 1);
    expect([...clouds.view.size]).toEqual([1280, 720]);
    clouds.resize([1280, 720], 4);
    expect([...clouds.view.size]).toEqual([320, 180]);
    clouds.dispose();
  });

  it('the creation options size the first view the same way', async () => {
    const small = await create({ size: [1366, 768], renderScale: 3 });
    expect([...small.view.size]).toEqual([455, 256]);
    small.dispose();
    const odd = await create({ size: [3, 1] });
    expect([...odd.view.size]).toEqual([2, 1]);
    odd.dispose();
  });

  it('does not regenerate the noise: the next encode is the march only', async () => {
    const clouds = await createEncoded();
    clouds.resize([300, 200], 1);
    expect(order(encodeOnce(clouds))).toEqual([MARCH]);
    clouds.dispose();
  });

  it('before the first encode it does not make the noise pass disappear', async () => {
    const clouds = await create();
    clouds.resize([300, 200]);
    expect(order(encodeOnce(clouds))).toEqual([...NOISE, MARCH]);
    clouds.dispose();
  });
});

describe('dispose', () => {
  it('releases the four textures, the view, the four kernels and the march', async () => {
    const clouds = await createEncoded();
    expect(spies.textures).toHaveLength(4);
    expect(spies.passes).toHaveLength(5);
    expect(spies.textures.some((entry) => entry.destroyed)).toBe(false);
    clouds.dispose();
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.targets).toHaveLength(1);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
  });

  it('does not touch the sky', async () => {
    const clouds = await createEncoded();
    clouds.dispose();
    expect(() => skyViewLutUniform(sky)).not.toThrow();
    const { frame: recorder, passes } = recordingFrame();
    sky.encode(recorder);
    expect(passes.length).toBeGreaterThan(0);
  });

  it('a second dispose is silent', async () => {
    const clouds = await create();
    clouds.dispose();
    expect(() => clouds.dispose()).not.toThrow();
  });

  it('every other method throws after it, naming itself', async () => {
    const clouds = await create();
    clouds.dispose();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => clouds.encode(recorder, { time: 0, camera: CAMERA })).toThrow(new Error('raymarched-cloud-layer: encode called after dispose().'));
    expect(() => clouds.set({ coverage: 0.5 })).toThrow(new Error('raymarched-cloud-layer: set called after dispose().'));
    expect(() => clouds.resize([100, 100])).toThrow(new Error('raymarched-cloud-layer: resize called after dispose().'));
    expect(passes).toEqual([]);
  });

  it('can be called before the first encode, and the item then holds nothing', async () => {
    const clouds = await create();
    clouds.dispose();
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
  });
});
