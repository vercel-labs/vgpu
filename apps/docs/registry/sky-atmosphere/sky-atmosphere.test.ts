import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, frame, getMockGPUDeviceInstrumentation, init, target } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The util imports `frame`, `frameLoop`, `compute`, `effect`, `target` and `texture` from 'vgpu'. Wrap
// them so the tests can prove what it does with them: it never calls `frame()` or `frameLoop()` (the
// experience owns the frame), never calls a standalone `dispatch()` or `draw()` (those submit on their
// own), and releases every table it creates. (The tests import from 'vgpu/mock', a separate module id,
// so their own frames are not counted.)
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

import { createSkyAtmosphere, skyAtmosphereUniform } from './sky-atmosphere';
import type { SkyAtmosphere, SkyAtmosphereMedium, SkyAtmosphereOptions, SkyAtmosphereUniformValue } from './sky-atmosphere';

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

/**
 * Copies the uniform value (`sky`), keeps every other value (a target, a texture, the sampler, which
 * the mock device makes a plain object) by identity.
 */
function snapshot(bindings: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(bindings)) copy[key] = key === 'sky' ? structuredClone(value) : value;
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

const TRANSMITTANCE = 'sky-atmosphere-transmittance';
const MULTI_SCATTER = 'sky-atmosphere-multiscatter';
const SKY_VIEW = 'sky-atmosphere-sky-view';

/** The passes of one encode, as the label of each in order. */
const encodeOnce = (sky: SkyAtmosphere): RecordedPass[] => {
  const { frame: recorder, passes } = recordingFrame();
  sky.encode(recorder);
  return passes;
};
const order = (passes: RecordedPass[]) => passes.map((pass) => pass.label);
const FULL = [TRANSMITTANCE, MULTI_SCATTER, SKY_VIEW];
const SKY_VIEW_ONLY = [SKY_VIEW];

const uniformOf = (pass: RecordedPass): SkyAtmosphereUniformValue => {
  const bindings = pass.kind === 'compute' ? pass.dispatches[0]!.bindings : pass.bindings;
  return bindings.sky as SkyAtmosphereUniformValue;
};

const SUN: SkyAtmosphereOptions['sunDirection'] = [0.3, 0.4, 0.5];
const DEFAULT_MEDIUM: SkyAtmosphereMedium = {
  groundRadius: 6360,
  atmosphereRadius: 6460,
  rayleighScattering: [0.005802, 0.013558, 0.0331],
  rayleighScaleHeight: 8,
  mieScattering: [0.003996, 0.003996, 0.003996],
  mieAbsorption: [0.0044, 0.0044, 0.0044],
  mieScaleHeight: 1.2,
  mieG: 0.8,
  ozoneAbsorption: [0.00065, 0.001881, 0.000085],
  ozoneCenter: 25,
  ozoneWidth: 15,
  groundAlbedo: [0.3, 0.3, 0.3],
};

let gpu: Gpu;

beforeEach(async () => {
  gpu = await init();
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
  spies.dispatch.mockClear();
  spies.draw.mockClear();
  spies.passes.length = 0;
  spies.targets.length = 0;
  spies.textures.length = 0;
});

afterEach(() => {
  gpu.dispose();
});

async function create(options: Partial<SkyAtmosphereOptions> = {}): Promise<SkyAtmosphere> {
  return createSkyAtmosphere(gpu, { sunDirection: SUN, ...options });
}

/** An encoded item, as a caller has after its first frame: the next encode with no change adds nothing. */
async function createEncoded(options: Partial<SkyAtmosphereOptions> = {}): Promise<SkyAtmosphere> {
  const sky = await create(options);
  encodeOnce(sky);
  return sky;
}

describe('createSkyAtmosphere: construction', () => {
  it('is async, and all three pipelines are compiled when it resolves', async () => {
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const pending = create();
    expect(pending).toBeInstanceOf(Promise);
    const sky = await pending;
    // One pipeline per pass, created while the factory was waiting, not on the first encode.
    expect(instrumentation?.calls.createRenderPipelineAsync).toBe(2);
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(1);
    const render = instrumentation?.calls.createRenderPipeline;
    const computePipelines = instrumentation?.calls.createComputePipeline;
    // In a real frame, which does reach the device: the first encode creates no pipeline.
    frame(gpu, (current) => sky.encode(current));
    expect(instrumentation?.calls.createRenderPipeline).toBe(render);
    expect(instrumentation?.calls.createComputePipeline).toBe(computePipelines);
    expect(instrumentation?.calls.createRenderPipelineAsync).toBe(2);
    expect(instrumentation?.calls.createComputePipelineAsync).toBe(1);
    sky.dispose();
  });

  it('exposes three rgba16float tables of 256 x 64, 32 x 32 and 192 x 108, and a sampler', async () => {
    const textureDescriptors: GPUTextureDescriptor[] = [];
    const createTexture = gpu.gpu.createTexture.bind(gpu.gpu);
    vi.spyOn(gpu.gpu, 'createTexture').mockImplementation((descriptor) => {
      textureDescriptors.push(descriptor);
      return createTexture(descriptor);
    });
    const sky = await create();
    expect([...sky.transmittance.size]).toEqual([256, 64]);
    expect(sky.transmittance.format).toBe('rgba16float');
    expect([...sky.skyView.size]).toEqual([192, 108]);
    expect(sky.skyView.format).toBe('rgba16float');
    expect(sky.multiScatter.format).toBe('rgba16float');
    expect([sky.multiScatter.size[0], sky.multiScatter.size[1]]).toEqual([32, 32]);
    expect(sky.sampler).toBeDefined();
    // The compute pass writes the multi-scatter table and the sky-view pass samples it.
    const TEXTURE_BINDING = 0x04;
    const STORAGE_BINDING = 0x08;
    const tables = textureDescriptors.filter((descriptor) => (descriptor.usage & STORAGE_BINDING) !== 0);
    expect(tables).toHaveLength(1);
    expect(tables[0]!.format).toBe('rgba16float');
    expect(tables[0]!.usage & TEXTURE_BINDING).toBeTruthy();
    // Exactly three tables.
    expect(spies.targets).toHaveLength(2);
    expect(spies.textures).toHaveLength(1);
    sky.dispose();
  });

  it('keeps the same tables for the life of the item', async () => {
    const sky = await create();
    const tables = [sky.transmittance, sky.multiScatter, sky.skyView, sky.sampler];
    encodeOnce(sky);
    sky.set({ sunDirection: [0, 1, 0], altitude: 50, medium: { mieG: 0.5 } });
    encodeOnce(sky);
    expect([sky.transmittance, sky.multiScatter, sky.skyView, sky.sampler]).toEqual(tables);
    sky.dispose();
  });

  it('rejects when a pipeline fails to compile, after releasing everything it made', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createComputePipelineAsync').mockRejectedValue(new Error('compile failed'));
    await expect(create()).rejects.toThrow(/compilation failed/);
    failing.mockRestore();
    expect(spies.targets).toHaveLength(2);
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.textures).toHaveLength(1);
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes).toHaveLength(3);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
  });

  it('rejects when a render pipeline fails to compile, after releasing everything it made', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createRenderPipelineAsync').mockRejectedValue(new Error('render compile failed'));
    await expect(create()).rejects.toThrow(/compilation failed/);
    failing.mockRestore();
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
  });
});

describe('encode: the passes of each state', () => {
  it('first call: transmittance render pass, multi-scatter compute pass, sky-view render pass, in this order', async () => {
    const sky = await create();
    const passes = encodeOnce(sky);
    expect(passes.map((pass) => pass.kind)).toEqual(['render', 'compute', 'render']);
    expect(order(passes)).toEqual(FULL);
    const [transmittance, multiScatter, skyView] = passes as [
      Extract<RecordedPass, { kind: 'render' }>,
      Extract<RecordedPass, { kind: 'compute' }>,
      Extract<RecordedPass, { kind: 'render' }>,
    ];
    expect(transmittance.target).toBe(sky.transmittance);
    expect(skyView.target).toBe(sky.skyView);
    // One workgroup per texel of the 32 x 32 table; its 64 threads integrate the 64 directions.
    expect(multiScatter.dispatches.map((d) => [d.label, d.workgroups])).toEqual([[MULTI_SCATTER, [32, 32, 1]]]);
    sky.dispose();
  });

  it('wires the passes as a chain: transmittance, then multi-scatter reading it, then sky view reading both', async () => {
    const sky = await create();
    const [transmittance, multiScatter, skyView] = encodeOnce(sky) as [
      Extract<RecordedPass, { kind: 'render' }>,
      Extract<RecordedPass, { kind: 'compute' }>,
      Extract<RecordedPass, { kind: 'render' }>,
    ];
    const kernel = multiScatter.dispatches[0]!.bindings;
    expect(Object.keys(transmittance.bindings)).toEqual(['sky']);
    expect(Object.keys(kernel).sort()).toEqual(['multiScatter', 'samp', 'sky', 'transmittance']);
    expect(Object.keys(skyView.bindings).sort()).toEqual(['multiScatter', 'samp', 'sky', 'transmittance']);
    // By identity, one binding at a time: a swap of two tables must not pass.
    expect(kernel.transmittance).toBe(sky.transmittance);
    expect(kernel.multiScatter).toBe(sky.multiScatter);
    expect(kernel.samp).toBe(sky.sampler);
    expect(skyView.bindings.transmittance).toBe(sky.transmittance);
    expect(skyView.bindings.multiScatter).toBe(sky.multiScatter);
    expect(skyView.bindings.samp).toBe(sky.sampler);
    // The pass that writes a table is never one that reads it.
    expect(transmittance.target).not.toBe(skyView.target);
    sky.dispose();
  });

  it('adds nothing when nothing changed, however often it is called', async () => {
    const sky = await createEncoded();
    expect(encodeOnce(sky)).toEqual([]);
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('sun direction, altitude or sun illuminance alone: the sky-view pass only', async () => {
    const sky = await createEncoded();
    const changes = [
      { sunDirection: [0, 0.2, 1] as const },
      { altitude: 120 },
      { sunIlluminance: [2, 1.5, 1] as const },
    ];
    for (const change of changes) {
      sky.set(change);
      const passes = encodeOnce(sky);
      expect(order(passes), JSON.stringify(change)).toEqual(SKY_VIEW_ONLY);
      expect(passes[0]!.kind).toBe('render');
      expect((passes[0] as Extract<RecordedPass, { kind: 'render' }>).target).toBe(sky.skyView);
      expect(encodeOnce(sky), JSON.stringify(change)).toEqual([]);
    }
    sky.dispose();
  });

  it('a medium change: all three passes again, in order', async () => {
    const sky = await createEncoded();
    const changes: Partial<SkyAtmosphereMedium>[] = [
      { mieG: 0.5 },
      { rayleighScattering: [0.006, 0.0136, 0.0331] },
      { groundRadius: 6370, atmosphereRadius: 6470 },
      { ozoneWidth: 10 },
      { groundAlbedo: [0.1, 0.2, 0.3] },
    ];
    for (const medium of changes) {
      sky.set({ medium });
      expect(order(encodeOnce(sky)), JSON.stringify(medium)).toEqual(FULL);
      expect(encodeOnce(sky), JSON.stringify(medium)).toEqual([]);
    }
    sky.dispose();
  });

  it('a medium change together with a sun change is still three passes, not four', async () => {
    const sky = await createEncoded();
    sky.set({ medium: { mieScaleHeight: 2 }, sunDirection: [1, 0.1, 0] });
    expect(order(encodeOnce(sky))).toEqual(FULL);
    sky.dispose();
  });

  it('adds no pass for `set` with the values it already has, or with nothing', async () => {
    const sky = await createEncoded({ altitude: 10, sunIlluminance: [1, 2, 3] });
    sky.set({});
    sky.set({ sunDirection: SUN, altitude: 10, sunIlluminance: [1, 2, 3], sunAngularRadius: 0.004651 });
    sky.set({ medium: {} });
    sky.set({ medium: { mieG: 0.8, groundRadius: 6360, rayleighScattering: [0.005802, 0.013558, 0.0331] } });
    // The same direction scaled (an exact doubling): it is normalised before it is compared.
    sky.set({ sunDirection: [0.6, 0.8, 1] });
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('compares an altitude under 1 m after raising it to 1 m', async () => {
    const sky = await createEncoded({ altitude: 0.2 });
    sky.set({ altitude: -5 });
    sky.set({ altitude: 1 });
    sky.set({ altitude: 0 });
    expect(encodeOnce(sky)).toEqual([]);
    sky.set({ altitude: 1.5 });
    expect(order(encodeOnce(sky))).toEqual(SKY_VIEW_ONLY);
    sky.dispose();
  });

  it('an altitude change the shader cannot see (under the f32 step of 0.49 m at the surface) adds no pass', async () => {
    const sky = await createEncoded({ altitude: 2 });
    sky.set({ altitude: 2.0001 });
    expect(encodeOnce(sky)).toEqual([]);
    sky.set({ altitude: 3 });
    expect(order(encodeOnce(sky))).toEqual(SKY_VIEW_ONLY);
    sky.dispose();
  });

  it('`sunAngularRadius` changes no table', async () => {
    const sky = await createEncoded();
    sky.set({ sunAngularRadius: 0.01 });
    expect(encodeOnce(sky)).toEqual([]);
    expect(skyAtmosphereUniform(sky).sunAngularRadius).toBe(0.01);
    sky.dispose();
  });

  it('the sky-view table depends on the sun\'s height, not its azimuth: turning the sun at one height adds no pass', async () => {
    const sky = await createEncoded({ sunDirection: [3, 4, 0] });
    sky.set({ sunDirection: [0, 4, 3] }); // y is 4 / 5 in both
    expect(encodeOnce(sky)).toEqual([]);
    // The uniform follows the new azimuth all the same, for the caller's own shaders.
    expect(skyAtmosphereUniform(sky).sunDirection[0]).toBeCloseTo(0, 12);
    sky.dispose();
  });

  it('applies several changes made before one encode with one set of passes', async () => {
    const sky = await createEncoded();
    sky.set({ sunDirection: [0, 1, 0] });
    sky.set({ altitude: 30 });
    sky.set({ medium: { mieG: 0.3 } });
    sky.set({ medium: { mieG: 0.4, ozoneCenter: 20 } });
    const passes = encodeOnce(sky);
    expect(order(passes)).toEqual(FULL);
    const uniform = uniformOf(passes[0]!);
    expect(uniform.mieG).toBe(0.4);
    expect(uniform.ozoneCenter).toBe(20);
    expect(uniform.sunDirection).toEqual([0, 1, 0]);
    expect(uniform.observerHeight).toBeCloseTo(6360.03, 9);
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('a change that is put back before the next encode adds nothing', async () => {
    const sky = await createEncoded();
    sky.set({ altitude: 500, medium: { mieG: 0.1 } });
    sky.set({ altitude: 2, medium: { mieG: 0.8 } });
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('can be encoded twice into one frame: the second adds nothing', async () => {
    const sky = await create();
    const { frame: recorder, passes } = recordingFrame();
    sky.encode(recorder);
    sky.encode(recorder);
    expect(order(passes)).toEqual(FULL);
    sky.dispose();
  });
});

describe('the values the passes receive', () => {
  it('defaults to the example\'s Earth: medium, sun illuminance 1, sun radius 0.4651 mrad, altitude 2 m', async () => {
    const sky = await create();
    const uniform = uniformOf(encodeOnce(sky)[0]!);
    const { groundRadius, ...rest } = DEFAULT_MEDIUM;
    expect(uniform).toMatchObject({ groundRadius, ...rest });
    expect(uniform.sunIlluminance).toEqual([1, 1, 1]);
    expect(uniform.sunAngularRadius).toBe(0.004651);
    expect(uniform.observerHeight).toBeCloseTo(6360.002, 9);
    expect(uniform._pad0).toBe(0);
    expect(uniform._pad1).toBe(0);
    sky.dispose();
  });

  it('normalises the sun direction and puts the observer `altitude / 1000` km above the ground', async () => {
    const sky = await create({ sunDirection: [3, 4, 0], altitude: 250 });
    const uniform = uniformOf(encodeOnce(sky)[0]!);
    expect(uniform.sunDirection[0]).toBeCloseTo(0.6, 12);
    expect(uniform.sunDirection[1]).toBeCloseTo(0.8, 12);
    expect(uniform.sunDirection[2]).toBe(0);
    expect(uniform.observerHeight).toBeCloseTo(6360.25, 9);
    sky.dispose();
  });

  it('raises an altitude under 1 m to 1 m', async () => {
    for (const altitude of [0, 0.5, -10]) {
      const sky = await create({ altitude });
      expect(skyAtmosphereUniform(sky).observerHeight).toBeCloseTo(6360.001, 9);
      sky.dispose();
    }
  });

  it('merges `medium` field by field into the current medium', async () => {
    const sky = await createEncoded({ medium: { mieG: 0.5, rayleighScaleHeight: 7 } });
    expect(skyAtmosphereUniform(sky)).toMatchObject({ mieG: 0.5, rayleighScaleHeight: 7, mieScaleHeight: 1.2 });
    sky.set({ medium: { mieScaleHeight: 2 } });
    expect(skyAtmosphereUniform(sky)).toMatchObject({ mieG: 0.5, rayleighScaleHeight: 7, mieScaleHeight: 2 });
    sky.set({ altitude: 40 });
    expect(skyAtmosphereUniform(sky)).toMatchObject({ mieG: 0.5, rayleighScaleHeight: 7, mieScaleHeight: 2 });
    sky.dispose();
  });

  it('gives every pass of one encode the same values', async () => {
    const sky = await create();
    sky.set({ sunDirection: [0, 0.1, 1], altitude: 33, sunIlluminance: [4, 3, 2], medium: { mieG: 0.6 } });
    const passes = encodeOnce(sky);
    const [first, second, third] = passes.map(uniformOf) as [SkyAtmosphereUniformValue, SkyAtmosphereUniformValue, SkyAtmosphereUniformValue];
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(first).toEqual(skyAtmosphereUniform(sky));
    sky.dispose();
  });

  it('`skyAtmosphereUniform` returns a new plain object each time, with arrays the caller can change', async () => {
    const sky = await create();
    const first = skyAtmosphereUniform(sky);
    const second = skyAtmosphereUniform(sky);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    first.sunDirection[0] = 99;
    first.rayleighScattering[0] = 99;
    first.sunIlluminance[0] = 99;
    first.mieG = 99;
    expect(skyAtmosphereUniform(sky)).toEqual(second);
    expect(Object.keys(first).sort()).toEqual(
      [
        'rayleighScattering', 'rayleighScaleHeight', 'mieScattering', 'mieScaleHeight', 'mieAbsorption', 'mieG',
        'ozoneAbsorption', 'ozoneCenter', 'groundAlbedo', 'ozoneWidth', 'sunIlluminance', 'groundRadius',
        'sunDirection', 'atmosphereRadius', 'observerHeight', 'sunAngularRadius', '_pad0', '_pad1',
      ].sort(),
    );
    // The item took copies of what it was given.
    sky.set({});
    const sun: [number, number, number] = [0, 1, 0];
    const illuminance: [number, number, number] = [1, 1, 1];
    sky.set({ sunDirection: sun, sunIlluminance: illuminance });
    sun[1] = 0;
    illuminance[0] = 50;
    expect(skyAtmosphereUniform(sky).sunDirection).toEqual([0, 1, 0]);
    expect(skyAtmosphereUniform(sky).sunIlluminance).toEqual([1, 1, 1]);
    sky.dispose();
  });

  it('refuses an object that is not an item', () => {
    expect(() => skyAtmosphereUniform({} as SkyAtmosphere)).toThrow(/sky-atmosphere/);
  });
});

/** Each case: the field the message names, and the options or values that break it. */
const BAD: { field: string; values: Record<string, unknown> }[] = [
  { field: 'sunDirection', values: { sunDirection: [0, 0, 0] } },
  { field: 'sunDirection', values: { sunDirection: [Number.NaN, 1, 0] } },
  { field: 'sunDirection', values: { sunDirection: [Infinity, 1, 0] } },
  { field: 'sunDirection', values: { sunDirection: [1, 0] } },
  { field: 'altitude', values: { altitude: Number.NaN } },
  { field: 'altitude', values: { altitude: Infinity } },
  { field: 'altitude', values: { altitude: 100000 } },
  { field: 'altitude', values: { altitude: 123456 } },
  { field: 'sunIlluminance', values: { sunIlluminance: [1, -0.1, 1] } },
  { field: 'sunIlluminance', values: { sunIlluminance: [1, Number.NaN, 1] } },
  { field: 'sunAngularRadius', values: { sunAngularRadius: 0 } },
  { field: 'sunAngularRadius', values: { sunAngularRadius: -0.001 } },
  { field: 'sunAngularRadius', values: { sunAngularRadius: 0.11 } },
  { field: 'sunAngularRadius', values: { sunAngularRadius: Number.NaN } },
  { field: 'groundRadius', values: { medium: { groundRadius: 0 } } },
  { field: 'groundRadius', values: { medium: { groundRadius: -1 } } },
  { field: 'groundRadius', values: { medium: { groundRadius: Number.NaN } } },
  { field: 'atmosphereRadius', values: { medium: { atmosphereRadius: 6360 } } },
  { field: 'atmosphereRadius', values: { medium: { atmosphereRadius: 6000 } } },
  { field: 'atmosphereRadius', values: { medium: { atmosphereRadius: Infinity } } },
  { field: 'rayleighScaleHeight', values: { medium: { rayleighScaleHeight: 0 } } },
  { field: 'mieScaleHeight', values: { medium: { mieScaleHeight: -1 } } },
  { field: 'ozoneWidth', values: { medium: { ozoneWidth: 0 } } },
  { field: 'ozoneCenter', values: { medium: { ozoneCenter: Number.NaN } } },
  { field: 'mieG', values: { medium: { mieG: 1 } } },
  { field: 'mieG', values: { medium: { mieG: -0.995 } } },
  { field: 'mieG', values: { medium: { mieG: Number.NaN } } },
  { field: 'rayleighScattering', values: { medium: { rayleighScattering: [0.005, -0.001, 0.03] } } },
  { field: 'mieScattering', values: { medium: { mieScattering: [0.004, 0.004, -1e-9] } } },
  { field: 'mieAbsorption', values: { medium: { mieAbsorption: [-0.0044, 0.0044, 0.0044] } } },
  { field: 'ozoneAbsorption', values: { medium: { ozoneAbsorption: [0, 0, -0.1] } } },
  { field: 'groundAlbedo', values: { medium: { groundAlbedo: [0.3, -0.3, 0.3] } } },
  { field: 'groundAlbedo', values: { medium: { groundAlbedo: [0.3, 0.3, Number.NaN] } } },
  // A medium whose top is lower than the camera: the merged values are what is checked.
  { field: 'altitude', values: { altitude: 5000, medium: { atmosphereRadius: 6362 } } },
];

describe('validation', () => {
  it('createSkyAtmosphere rejects a bad value with a RangeError that names the field, before creating anything', async () => {
    for (const { field, values } of BAD) {
      const error = await create(values as Partial<SkyAtmosphereOptions>).then(
        () => undefined,
        (caught: unknown) => caught,
      );
      expect(error, JSON.stringify(values)).toBeInstanceOf(RangeError);
      const message = (error as RangeError).message;
      expect(message.startsWith('sky-atmosphere: '), message).toBe(true);
      expect(message, JSON.stringify(values)).toContain(field);
    }
    await expect(createSkyAtmosphere(gpu, {} as SkyAtmosphereOptions)).rejects.toThrow(/^sky-atmosphere: sunDirection/);
    expect(spies.targets).toHaveLength(0);
    expect(spies.textures).toHaveLength(0);
    expect(spies.passes).toHaveLength(0);
  });

  it('set throws the same RangeError and changes nothing', async () => {
    const sky = await createEncoded();
    const before = skyAtmosphereUniform(sky);
    for (const { field, values } of BAD) {
      let error: unknown;
      try {
        sky.set(values as never);
      } catch (caught) {
        error = caught;
      }
      expect(error, JSON.stringify(values)).toBeInstanceOf(RangeError);
      expect((error as RangeError).message.startsWith('sky-atmosphere: ')).toBe(true);
      expect((error as RangeError).message, JSON.stringify(values)).toContain(field);
    }
    expect(skyAtmosphereUniform(sky)).toEqual(before);
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('a bad field among good ones changes none of them', async () => {
    const sky = await createEncoded();
    const before = skyAtmosphereUniform(sky);
    expect(() => sky.set({ sunDirection: [0, 1, 0], altitude: 80, medium: { mieG: 0.3, mieScaleHeight: -1 } })).toThrow(/mieScaleHeight/);
    expect(() => sky.set({ sunDirection: [0, 1, 0], altitude: 80, sunIlluminance: [1, 1, -1] })).toThrow(/sunIlluminance/);
    expect(skyAtmosphereUniform(sky)).toEqual(before);
    expect(encodeOnce(sky)).toEqual([]);
    sky.dispose();
  });

  it('accepts the limits of each range', async () => {
    const sky = await createEncoded();
    sky.set({ medium: { mieG: 0.99 } });
    sky.set({ medium: { mieG: -0.99 } });
    sky.set({ sunAngularRadius: 0.1 });
    sky.set({ sunIlluminance: [0, 0, 0] });
    sky.set({ medium: { groundAlbedo: [0, 0, 0], ozoneAbsorption: [0, 0, 0], mieAbsorption: [0, 0, 0] } });
    sky.set({ altitude: 99999 });
    sky.dispose();
  });
});

describe('never submits on its own', () => {
  it('never calls frame() or frameLoop(), standalone dispatch() or draw(), and never advances the clock', async () => {
    const sky = await create();
    const framesBefore = clock(gpu).frameCount;
    encodeOnce(sky);
    sky.set({ medium: { mieG: 0.5 } });
    encodeOnce(sky);
    sky.set({ sunDirection: [0, 1, 0] });
    encodeOnce(sky);
    sky.dispose();
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    expect(clock(gpu).frameCount).toBe(framesBefore);
  });

  it('encode, set and dispose put nothing on the queue outside the frame', async () => {
    const sky = await create();
    const submit = vi.spyOn(gpu.gpu.queue, 'submit');
    sky.set({ sunDirection: [0, 1, 0], medium: { mieG: 0.4 } });
    expect(submit).not.toHaveBeenCalled();
    frame(gpu, (current) => {
      sky.encode(current);
      expect(submit).not.toHaveBeenCalled();
    });
    expect(submit).toHaveBeenCalledTimes(1);
    sky.dispose();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('inside a real frame: one command encoder, two render passes, one compute pass with one dispatch, one submit', async () => {
    const sky = await create();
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
      sky.encode(current);
      expect(submit).not.toHaveBeenCalled();
    });
    expect(encoderSpy).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({ compute: 1, render: 2, dispatches: 1 });
    expect(submit).toHaveBeenCalledTimes(1);

    // Only the sun moves: one render pass.
    counts.compute = counts.render = counts.dispatches = 0;
    sky.set({ sunDirection: [0, 0.2, 1] });
    frame(gpu, (current) => sky.encode(current));
    expect(counts).toEqual({ compute: 0, render: 1, dispatches: 0 });

    // Nothing changed: the frame holds no pass of the item.
    counts.compute = counts.render = counts.dispatches = 0;
    frame(gpu, (current) => sky.encode(current));
    expect(counts).toEqual({ compute: 0, render: 0, dispatches: 0 });

    // The medium changed: all three again.
    counts.compute = counts.render = counts.dispatches = 0;
    sky.set({ medium: { mieG: 0.3 } });
    frame(gpu, (current) => sky.encode(current));
    expect(counts).toEqual({ compute: 1, render: 2, dispatches: 1 });
    expect(spies.dispatch).not.toHaveBeenCalled();
    expect(spies.draw).not.toHaveBeenCalled();
    sky.dispose();
  });
});

describe('dispose', () => {
  it('releases the three tables and the three passes, and a second dispose is harmless', async () => {
    const sky = await create();
    encodeOnce(sky);
    expect(spies.targets.some((entry) => entry.destroyed)).toBe(false);
    expect(spies.textures.some((entry) => entry.destroyed)).toBe(false);
    expect(spies.passes.some((entry) => entry.disposed)).toBe(false);
    expect(spies.targets).toHaveLength(2);
    expect(spies.textures).toHaveLength(1);
    expect(spies.passes).toHaveLength(3);

    sky.dispose();
    expect(spies.targets.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.textures.every((entry) => entry.destroyed)).toBe(true);
    expect(spies.passes.every((entry) => entry.disposed)).toBe(true);
    expect(() => sky.dispose()).not.toThrow();
  });

  it('refuses encode, set and the uniform afterwards with an error that says it was disposed', async () => {
    const sky = await createEncoded();
    sky.dispose();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => sky.encode(recorder)).toThrow(/disposed/);
    expect(() => sky.set({ altitude: 10 })).toThrow(/disposed/);
    expect(() => sky.set({})).toThrow(/disposed/);
    expect(() => skyAtmosphereUniform(sky)).toThrow(/disposed/);
    expect(passes).toHaveLength(0);
  });

  it('does not touch a target the experience owns', async () => {
    const mine = target(gpu, { size: [256, 64], format: 'rgba16float' });
    let destroyed = false;
    mine.color.onDestroy(() => {
      destroyed = true;
    });
    const sky = await create();
    encodeOnce(sky);
    sky.dispose();
    expect(destroyed).toBe(false);
  });

  it('two items do not share anything: disposing one leaves the other encoding', async () => {
    const first = await createEncoded();
    const second = await createEncoded({ altitude: 40 });
    expect(second.transmittance).not.toBe(first.transmittance);
    expect(second.skyView).not.toBe(first.skyView);
    expect(second.multiScatter).not.toBe(first.multiScatter);
    first.dispose();
    second.set({ sunDirection: [0, 1, 0] });
    expect(order(encodeOnce(second))).toEqual(SKY_VIEW_ONLY);
    second.dispose();
  });
});
