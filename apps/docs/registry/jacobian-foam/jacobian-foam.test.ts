import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, frame, getMockGPUDeviceInstrumentation, init, sampler, target, texture } from 'vgpu/mock';
import type { Frame, Target } from 'vgpu/mock';

// The primitive imports `frame`, `frameLoop` and `effect` from 'vgpu'. Wrap them so the tests can prove it
// never calls the first two (the experience owns the frame) and so they can tell which effect
// renders into which target and with which bindings. (The tests import from 'vgpu/mock', a separate
// module id, so their own frames are not counted.)
interface EffectRecord {
  label: string;
  bindings: Record<string, unknown>;
  disposed: boolean;
}
const spies = vi.hoisted(() => ({
  frame: vi.fn(),
  frameLoop: vi.fn(),
  effects: new WeakMap<object, { label: string; bindings: Record<string, unknown>; disposed: boolean }>(),
  // Every pair of maps the primitive asked vgpu for, with whether each half was destroyed.
  pairs: [] as { destroyed: [boolean, boolean] }[],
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
  const recordingEffect: typeof original.effect = (gpu, shader, opts) => {
    const created = original.effect(gpu, shader, opts);
    const record: EffectRecord = { label: opts?.label ?? '', bindings: {}, disposed: false };
    merge(record.bindings, (opts?.set ?? {}) as Record<string, unknown>);
    spies.effects.set(created, record);
    const set = created.set.bind(created);
    created.set = (values) => {
      const result = set(values); // a rejected value must not be recorded
      merge(record.bindings, values as Record<string, unknown>);
      return result;
    };
    const dispose = created.dispose.bind(created);
    created.dispose = () => {
      record.disposed = true;
      return dispose();
    };
    return created;
  };
  const recordingPingPong: typeof original.pingPong = (gpu, width, height, opts) => {
    const pair = original.pingPong(gpu, width, height, opts);
    const record: { destroyed: [boolean, boolean] } = { destroyed: [false, false] };
    // `read` and `write` are the two halves; subscribe before any swap.
    pair.read.onDestroy(() => {
      record.destroyed[0] = true;
    });
    pair.write.onDestroy(() => {
      record.destroyed[1] = true;
    });
    spies.pairs.push(record);
    return pair;
  };
  return {
    ...original,
    effect: recordingEffect,
    pingPong: recordingPingPong,
    frame: spies.frame,
    frameLoop: spies.frameLoop,
  };
});

import { createJacobianFoam, jacobianFoamLaceUniform, type JacobianFoam, type JacobianFoamOptions } from './jacobian-foam';

type Gpu = Awaited<ReturnType<typeof init>>;

interface Params {
  scale: number[];
  patchSize: number;
  threshold: number;
  softness: number;
  lifetime: number;
  deltaSeconds: number;
  discardPrevious: number;
}

interface RecordedPass {
  /** The target the pass renders into. */
  target: Target;
  /** True when the pass was opened with `clear: false`. */
  preserves: boolean;
  label: string;
  /** The bindings the effect had when the pass was opened. */
  bindings: Record<string, unknown>;
  params: Params;
}

/** A frame that records the passes it is asked to open instead of encoding them. */
function recordingFrame(): { frame: Frame; passes: RecordedPass[] } {
  const passes: RecordedPass[] = [];
  const recorder = {
    pass(first: Target | { target: Target; clear?: unknown }, body: object) {
      const record = spies.effects.get(body);
      const bindings = { ...(record?.bindings ?? {}) };
      const into = 'target' in first ? first.target : first;
      const preserves = 'target' in first && first.clear === false;
      passes.push({
        target: into,
        preserves,
        label: record?.label ?? '',
        bindings,
        params: structuredClone(bindings.params) as Params,
      });
    },
  };
  return { frame: recorder as unknown as Frame, passes };
}

const SCALE: [number, number, number] = [-14, 34, -14];

let gpu: Gpu;
let displacement: Target;

function options(extra: Partial<JacobianFoamOptions> = {}): JacobianFoamOptions {
  return { displacement, patchSize: 265, scale: SCALE, ...extra };
}

/** Runs `count` encodes in one recording frame and returns the passes and the texture after each. */
function run(foam: JacobianFoam, deltas: number[]): { passes: RecordedPass[]; textures: Target[] } {
  const { frame: recorder, passes } = recordingFrame();
  const textures: Target[] = [];
  for (const delta of deltas) {
    foam.encode(recorder, delta);
    textures.push(foam.texture);
  }
  return { passes, textures };
}

beforeEach(async () => {
  gpu = await init();
  displacement = target(gpu, { size: [256, 256], format: 'rgba16float' });
  spies.frame.mockClear();
  spies.frameLoop.mockClear();
});

afterEach(() => {
  gpu.dispose();
});

describe('createJacobianFoam: creation', () => {
  it('builds a 256 x 256 rg16float map by default and a linear repeat sampler', async () => {
    const foam = await createJacobianFoam(gpu, options());
    expect(foam.size).toBe(256);
    expect(foam.patchSize).toBe(265);
    expect([...foam.texture.size]).toEqual([256, 256]);
    expect(foam.texture.format).toBe('rg16float');
    // The gpu caches samplers by descriptor: the same descriptor gives the same sampler.
    expect(foam.sampler).toBe(
      sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }),
    );
    expect(foam.sampler).not.toBe(sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }));
    foam.dispose();
  });

  it('uses the requested size for both maps', async () => {
    const foam = await createJacobianFoam(gpu, options({ size: 64 }));
    expect(foam.size).toBe(64);
    const { passes } = run(foam, [0, 0]);
    for (const pass of passes) {
      expect([...pass.target.size]).toEqual([64, 64]);
      expect(pass.target.format).toBe('rg16float');
    }
    foam.dispose();
  });

  it('accepts a texture as well as a target for the displacement', async () => {
    const field = texture(gpu, { kind: '2d', size: [128, 128], format: 'rgba16float', usage: ['texture_binding', 'copy_dst'] });
    const foam = await createJacobianFoam(gpu, options({ displacement: field }));
    const { passes } = run(foam, [0]);
    expect(passes[0]!.bindings.displacement).toBe(field);
    foam.dispose();
  });

  it('gives the pass the options and the documented defaults', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { passes } = run(foam, [1 / 60]);
    const { deltaSeconds, ...rest } = passes[0]!.params;
    expect(rest).toEqual({
      scale: [-14, 34, -14],
      patchSize: 265,
      threshold: 0.9,
      softness: 0.325,
      lifetime: 4,
      discardPrevious: 0,
    });
    expect(deltaSeconds).toBeCloseTo(1 / 60, 12);
    foam.dispose();

    const custom = await createJacobianFoam(gpu, options({ threshold: 0.75, softness: 0.2, lifetime: 9, scale: [-3, 5, -7] }));
    const { passes: customPasses } = run(custom, [0]);
    expect(customPasses[0]!.params).toMatchObject({ threshold: 0.75, softness: 0.2, lifetime: 9, scale: [-3, 5, -7] });
    custom.dispose();
  });

  it('binds the displacement, the repeat-linear sampler and the previous map', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const first = foam.texture;
    const { passes } = run(foam, [0]);
    expect(passes[0]!.label).toBe('jacobian-foam-accumulate');
    expect(passes[0]!.bindings.displacement).toBe(displacement);
    expect(passes[0]!.bindings.displacementSampler).toBe(foam.sampler);
    expect(passes[0]!.bindings.previous).toBe(first);
    foam.dispose();
  });

  it('rejects with a RangeError that names the field', async () => {
    const cases: [Partial<JacobianFoamOptions>, RegExp][] = [
      [{ patchSize: 0 }, /^jacobian-foam: patchSize/],
      [{ patchSize: -1 }, /^jacobian-foam: patchSize/],
      [{ patchSize: Number.NaN }, /^jacobian-foam: patchSize/],
      [{ patchSize: Infinity }, /^jacobian-foam: patchSize/],
      [{ softness: 0 }, /^jacobian-foam: softness/],
      [{ softness: -0.1 }, /^jacobian-foam: softness/],
      [{ lifetime: 0 }, /^jacobian-foam: lifetime/],
      [{ lifetime: Number.NaN }, /^jacobian-foam: lifetime/],
      [{ threshold: Number.NaN }, /^jacobian-foam: threshold/],
      [{ threshold: Infinity }, /^jacobian-foam: threshold/],
      [{ size: 8 }, /^jacobian-foam: size/],
      [{ size: 4096 }, /^jacobian-foam: size/],
      [{ size: 100.5 }, /^jacobian-foam: size/],
      [{ size: Number.NaN }, /^jacobian-foam: size/],
      [{ scale: [1, 2] as unknown as [number, number, number] }, /^jacobian-foam: scale/],
      [{ scale: [1, 2, 3, 4] as unknown as [number, number, number] }, /^jacobian-foam: scale/],
      [{ scale: [1, Number.NaN, 3] }, /^jacobian-foam: scale/],
      [{ scale: [1, 2, Infinity] }, /^jacobian-foam: scale/],
      [{ scale: undefined as unknown as [number, number, number] }, /^jacobian-foam: scale/],
      [{ displacement: target(gpu, { size: [256, 128], format: 'rgba16float' }) }, /^jacobian-foam: displacement/],
      [{ displacement: undefined as unknown as Target }, /^jacobian-foam: displacement/],
    ];
    for (const [extra, message] of cases) {
      const attempt = createJacobianFoam(gpu, options(extra));
      await expect(attempt).rejects.toBeInstanceOf(RangeError);
      await expect(attempt).rejects.toThrow(message);
    }
  });

  it('accepts the limits: sizes 16 and 2048, any finite threshold', async () => {
    for (const size of [16, 2048]) {
      const foam = await createJacobianFoam(gpu, options({ size }));
      expect(foam.size).toBe(size);
      foam.dispose();
    }
    for (const threshold of [-3, 0, 1e6]) {
      const foam = await createJacobianFoam(gpu, options({ threshold }));
      foam.dispose();
    }
  });

  it('rejects with vgpu\'s own error for a displacement that cannot be filtered, and releases both maps', async () => {
    const unfilterable = target(gpu, { size: [256, 256], format: 'r32float' });
    const before = spies.pairs.length;
    const attempt = createJacobianFoam(gpu, options({ displacement: unfilterable }));
    await expect(attempt).rejects.not.toBeInstanceOf(RangeError);
    await expect(attempt).rejects.toThrow(/filter/);
    expect(spies.pairs).toHaveLength(before + 1);
    expect(spies.pairs.at(-1)!.destroyed).toEqual([true, true]);
  });

  it('releases both maps and the effect when the pipeline does not compile, and rejects', async () => {
    const failing = vi.spyOn(gpu.gpu, 'createRenderPipelineAsync').mockRejectedValue(new Error('compile failed'));
    const before = spies.pairs.length;
    try {
      await expect(createJacobianFoam(gpu, options())).rejects.toThrow();
    } finally {
      failing.mockRestore();
    }
    expect(spies.pairs).toHaveLength(before + 1);
    expect(spies.pairs.at(-1)!.destroyed).toEqual([true, true]);
  });

  it('keeps both maps of a working item alive until dispose', async () => {
    const before = spies.pairs.length;
    const foam = await createJacobianFoam(gpu, options());
    run(foam, [0.1, 0.1]);
    expect(spies.pairs.at(-1)!.destroyed).toEqual([false, false]);
    foam.dispose();
    expect(spies.pairs).toHaveLength(before + 1);
    expect(spies.pairs.at(-1)!.destroyed).toEqual([true, true]);
  });

  it('does not call frame() or frameLoop()', async () => {
    const foam = await createJacobianFoam(gpu, options());
    run(foam, [0.1, 0.1]);
    foam.set({ lifetime: 2 });
    foam.reset();
    foam.dispose();
    expect(spies.frame).not.toHaveBeenCalled();
    expect(spies.frameLoop).not.toHaveBeenCalled();
  });

  it('never advances the clock, never opens a command encoder and never submits on its own', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    expect(instrumentation).toBeDefined();
    const encodersBefore = instrumentation?.calls.createCommandEncoder;
    const submit = vi.spyOn(gpu.gpu.queue, 'submit');
    const framesBefore = clock(gpu).frameCount;
    run(foam, [0.1, 0.1, 0.1]);
    foam.reset();
    foam.set({ lifetime: 3 });
    foam.dispose();
    expect(clock(gpu).frameCount).toBe(framesBefore);
    expect(instrumentation?.calls.createCommandEncoder).toBe(encodersBefore);
    expect(submit).not.toHaveBeenCalled();
    submit.mockRestore();
  });

  it('keeps a copy of the scale: mutating the caller\'s array changes nothing', async () => {
    const scale: [number, number, number] = [-14, 34, -14];
    const foam = await createJacobianFoam(gpu, options({ scale }));
    scale[0] = 99;
    foam.set({ scale });
    scale[2] = 77;
    const { passes } = run(foam, [0]);
    expect(passes[0]!.params.scale).toEqual([99, 34, -14]);
    foam.dispose();
  });
});

describe('encode', () => {
  it('adds exactly one render pass, into a map that clears and fills every texel', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { frame: recorder, passes } = recordingFrame();
    foam.encode(recorder, 1 / 60);
    expect(passes).toHaveLength(1);
    expect(passes[0]!.preserves).toBe(false);
    foam.encode(recorder, 1 / 60);
    expect(passes).toHaveLength(2);
    foam.dispose();
  });

  it('writes the other half of the pair than the one it reads, and texture is the one just written', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const initial = foam.texture;
    const { passes, textures } = run(foam, [0.1, 0.1, 0.1, 0.1, 0.1]);
    for (const [i, pass] of passes.entries()) {
      expect(pass.target).not.toBe(pass.bindings.previous);
      // `texture` after encode i is the target of pass i.
      expect(textures[i]).toBe(pass.target);
      // Each pass reads what the one before wrote (the first reads the untouched map).
      expect(pass.bindings.previous).toBe(i === 0 ? initial : passes[i - 1]!.target);
    }
    // The map alternates between exactly two textures.
    expect(new Set(passes.map((pass) => pass.target)).size).toBe(2);
    expect(textures[0]).not.toBe(textures[1]);
    expect(textures[0]).toBe(textures[2]);
    expect(textures[1]).toBe(textures[3]);
    expect(textures[0]).toBe(textures[4]);
    expect(initial).toBe(textures[1]); // the first pass wrote the other half
    foam.dispose();
  });

  it('keeps one texture between encodes: the getter does not change on its own', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const before = foam.texture;
    expect(foam.texture).toBe(before);
    run(foam, [0.1]);
    const after = foam.texture;
    expect(after).not.toBe(before);
    expect(foam.texture).toBe(after);
    foam.dispose();
  });

  it('two encodes in one frame are two steps; the second reads what the first wrote', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { passes } = run(foam, [1 / 60, 0]);
    expect(passes).toHaveLength(2);
    expect(passes[1]!.bindings.previous).toBe(passes[0]!.target);
    expect(passes[0]!.params.deltaSeconds).toBeCloseTo(1 / 60, 12);
    expect(passes[1]!.params.deltaSeconds).toBe(0);
    foam.dispose();
  });

  it('passes deltaSeconds as given: 0, a normal step and one above 1', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { passes } = run(foam, [0, 0.25, 3.5]);
    expect(passes.map((pass) => pass.params.deltaSeconds)).toEqual([0, 0.25, 3.5]);
    foam.dispose();
  });

  it('throws a RangeError for a bad deltaSeconds before encoding anything, and keeps the pair', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { frame: recorder, passes } = recordingFrame();
    const before = foam.texture;
    for (const bad of [-0.001, Number.NaN, Infinity, -Infinity, undefined as unknown as number, '1' as unknown as number]) {
      expect(() => foam.encode(recorder, bad)).toThrow(RangeError);
      expect(() => foam.encode(recorder, bad)).toThrow(/^jacobian-foam: deltaSeconds/);
    }
    expect(passes).toHaveLength(0);
    expect(foam.texture).toBe(before);
    foam.encode(recorder, 0.1);
    expect(passes[0]!.bindings.previous).toBe(before);
    foam.dispose();
  });

  it('does not swap the pair when the frame refuses the pass', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const before = foam.texture;
    const refusing = {
      pass() {
        throw new Error('frame canceled');
      },
    } as unknown as Frame;
    expect(() => foam.encode(refusing, 0.1)).toThrow('frame canceled');
    expect(foam.texture).toBe(before);
    foam.dispose();
  });

  it('does not touch the displacement it was given', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const size = [...displacement.size];
    const colors = displacement.colors;
    run(foam, [0.1, 0.1]);
    foam.reset();
    foam.dispose();
    expect([...displacement.size]).toEqual(size);
    expect(displacement.colors).toBe(colors);
  });

  it('throws when the displacement target was resized to a non-square size after creation', async () => {
    const resizable = target(gpu, { size: [64, 64], format: 'rgba16float' });
    const foam = await createJacobianFoam(gpu, options({ displacement: resizable }));
    resizable.resize([64, 32]);
    const { frame: recorder, passes } = recordingFrame();
    expect(() => foam.encode(recorder, 0.1)).toThrow(/^jacobian-foam: displacement/);
    expect(passes).toHaveLength(0);
    foam.dispose();
  });
});

describe('reset', () => {
  it('encodes nothing, and texture is still the map from before the reset', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { passes, textures } = run(foam, [0.1]);
    const before = foam.texture;
    foam.reset();
    expect(foam.texture).toBe(before);
    expect(foam.texture).toBe(textures[0]);
    expect(passes).toHaveLength(1);
    foam.dispose();
  });

  it('makes the next encode one pass that ignores the previous map, and only that one', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { frame: recorder, passes } = recordingFrame();
    foam.encode(recorder, 0.1);
    foam.encode(recorder, 0.1);
    foam.reset();
    foam.encode(recorder, 0.1);
    foam.encode(recorder, 0.1);
    expect(passes.map((pass) => pass.params.discardPrevious)).toEqual([0, 0, 1, 0]);
    expect(passes).toHaveLength(4);
    // After a reset the pair still alternates: the step that discards still reads the old half.
    expect(passes[2]!.bindings.previous).toBe(passes[1]!.target);
    foam.dispose();
  });

  it('twice before an encode is the same as once', async () => {
    const foam = await createJacobianFoam(gpu, options());
    foam.reset();
    foam.reset();
    const { frame: recorder, passes } = recordingFrame();
    foam.encode(recorder, 0.1);
    foam.encode(recorder, 0.1);
    expect(passes.map((pass) => pass.params.discardPrevious)).toEqual([1, 0]);
    foam.dispose();
  });

  it('a rejected encode does not use up the reset', async () => {
    const foam = await createJacobianFoam(gpu, options());
    foam.reset();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => foam.encode(recorder, -1)).toThrow(RangeError);
    foam.encode(recorder, 0.1);
    expect(passes[0]!.params.discardPrevious).toBe(1);
    foam.dispose();
  });
});

describe('set', () => {
  it('takes effect at the next encode, for each value', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const other = target(gpu, { size: [64, 64], format: 'rgba16float' });
    foam.set({ threshold: 0.9, softness: 0.1, lifetime: 12, scale: [-1, 2, -3], patchSize: 100, displacement: other });
    expect(foam.patchSize).toBe(100);
    const { passes } = run(foam, [0.1]);
    expect(passes[0]!.params).toMatchObject({
      threshold: 0.9,
      softness: 0.1,
      lifetime: 12,
      scale: [-1, 2, -3],
      patchSize: 100,
    });
    expect(passes[0]!.bindings.displacement).toBe(other);
    foam.dispose();
  });

  it('changes only what it is given', async () => {
    const foam = await createJacobianFoam(gpu, options({ threshold: 0.7 }));
    foam.set({ lifetime: 8 });
    foam.set({});
    const { passes } = run(foam, [0.1]);
    expect(passes[0]!.params).toMatchObject({ threshold: 0.7, softness: 0.325, lifetime: 8, patchSize: 265, scale: [-14, 34, -14] });
    foam.dispose();
  });

  it('does not clear the map, add a pass or flag a reset', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const before = foam.texture;
    const { frame: recorder, passes } = recordingFrame();
    foam.encode(recorder, 0.1);
    foam.set({ displacement: target(gpu, { size: [32, 32], format: 'rgba16float' }), patchSize: 10, scale: [1, 1, 1], lifetime: 1 });
    expect(passes).toHaveLength(1);
    foam.encode(recorder, 0.1);
    expect(passes[1]!.params.discardPrevious).toBe(0);
    expect(passes[1]!.bindings.previous).toBe(passes[0]!.target);
    expect(passes[0]!.bindings.previous).toBe(before);
    foam.dispose();
  });

  it('allows a displacement of another size and a texture in place of a target', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const field = texture(gpu, { kind: '2d', size: [512, 512], format: 'rgba16float', usage: ['texture_binding', 'copy_dst'] });
    foam.set({ displacement: field });
    const { passes } = run(foam, [0.1]);
    expect(passes[0]!.bindings.displacement).toBe(field);
    expect(foam.size).toBe(256);
    foam.dispose();
  });

  it('throws a RangeError that names the field and changes nothing', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const cases: [Parameters<JacobianFoam['set']>[0], RegExp][] = [
      [{ patchSize: 0 }, /^jacobian-foam: patchSize/],
      [{ patchSize: -5 }, /^jacobian-foam: patchSize/],
      [{ patchSize: Number.NaN }, /^jacobian-foam: patchSize/],
      [{ softness: 0 }, /^jacobian-foam: softness/],
      [{ softness: Infinity }, /^jacobian-foam: softness/],
      [{ lifetime: 0 }, /^jacobian-foam: lifetime/],
      [{ lifetime: -2 }, /^jacobian-foam: lifetime/],
      [{ threshold: Number.NaN }, /^jacobian-foam: threshold/],
      [{ threshold: -Infinity }, /^jacobian-foam: threshold/],
      [{ scale: [1, 2, Number.NaN] }, /^jacobian-foam: scale/],
      [{ scale: [1, 2] as unknown as [number, number, number] }, /^jacobian-foam: scale/],
      [{ displacement: target(gpu, { size: [64, 32], format: 'rgba16float' }) }, /^jacobian-foam: displacement/],
      [{ size: 128 } as never, /^jacobian-foam: size/],
    ];
    for (const [values, message] of cases) {
      expect(() => foam.set(values)).toThrow(RangeError);
      expect(() => foam.set(values)).toThrow(message);
    }
    // A bad value next to good ones applies none of them.
    expect(() => foam.set({ lifetime: 99, threshold: 0.1, softness: -1 })).toThrow(/softness/);
    expect(() => foam.set({ lifetime: 99, patchSize: 77, displacement: target(gpu, { size: [8, 4], format: 'rgba16float' }) })).toThrow(/displacement/);
    expect(foam.patchSize).toBe(265);
    const { passes } = run(foam, [0.1]);
    expect(passes[0]!.params).toMatchObject({
      patchSize: 265,
      threshold: 0.9,
      softness: 0.325,
      lifetime: 4,
      scale: [-14, 34, -14],
    });
    expect(passes[0]!.bindings.displacement).toBe(displacement);
    foam.dispose();
  });

  it('leaves a displacement that vgpu cannot filter to vgpu\'s own error, and changes nothing', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const unfilterable = target(gpu, { size: [256, 256], format: 'r32float' });
    let failure: unknown;
    try {
      foam.set({ displacement: unfilterable, patchSize: 77 });
    } catch (error) {
      failure = error;
    }
    // vgpu's error, not wrapped: it is not this item's RangeError.
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(RangeError);
    expect((failure as Error).message).toMatch(/filter/);
    expect(foam.patchSize).toBe(265);
    const { passes } = run(foam, [0.1]);
    expect(passes[0]!.bindings.displacement).toBe(displacement);
    expect(passes[0]!.params.patchSize).toBe(265);
    foam.dispose();
  });

  it('accepts a size equal to the current one', async () => {
    const foam = await createJacobianFoam(gpu, options());
    expect(() => foam.set({ size: 256 } as never)).not.toThrow();
    foam.dispose();
  });
});

describe('dispose', () => {
  it('releases the effect and both maps', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { passes } = run(foam, [0.1, 0.1]);
    const halves = [passes[0]!.target, passes[1]!.target];
    const destroyed = vi.fn();
    for (const half of halves) half.onDestroy(destroyed);
    foam.dispose();
    expect(destroyed).toHaveBeenCalledTimes(2);
  });

  it('disposes its effect', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const { frame: recorder } = recordingFrame();
    let effectRecord: { disposed: boolean } | undefined;
    const spyFrame = {
      pass(first: Target, body: object) {
        effectRecord = spies.effects.get(body);
        recorder.pass(first, body as never);
      },
    } as unknown as Frame;
    foam.encode(spyFrame, 0);
    expect(effectRecord?.disposed).toBe(false);
    foam.dispose();
    expect(effectRecord?.disposed).toBe(true);
  });

  it('does not touch the displacement, and a second dispose does nothing', async () => {
    const foam = await createJacobianFoam(gpu, options());
    const destroyed = vi.fn();
    displacement.onDestroy(destroyed);
    foam.dispose();
    expect(() => foam.dispose()).not.toThrow();
    expect(destroyed).not.toHaveBeenCalled();
  });

  it('makes encode, set, reset and texture throw an error that says it was disposed', async () => {
    const foam = await createJacobianFoam(gpu, options());
    foam.dispose();
    const { frame: recorder, passes } = recordingFrame();
    expect(() => foam.encode(recorder, 0.1)).toThrow(/^jacobian-foam: encode called after the item was disposed/);
    expect(() => foam.set({ lifetime: 2 })).toThrow(/^jacobian-foam: set called after the item was disposed/);
    expect(() => foam.reset()).toThrow(/^jacobian-foam: reset called after the item was disposed/);
    expect(() => foam.texture).toThrow(/^jacobian-foam: texture called after the item was disposed/);
    expect(passes).toHaveLength(0);
    expect(foam.size).toBe(256);
    expect(foam.patchSize).toBe(265);
  });

  it('is safe after the gpu was disposed first', async () => {
    const foam = await createJacobianFoam(gpu, options());
    run(foam, [0.1]);
    gpu.dispose();
    expect(() => foam.dispose()).not.toThrow();
    gpu = await init(); // for afterEach
  });
});

describe('integration with the mock frame', () => {
  it('encodes into a real frame the experience opened: one command encoder, and no frame() of its own', async () => {
    const foam = await createJacobianFoam(gpu, options({ size: 16 }));
    const instrumentation = getMockGPUDeviceInstrumentation(gpu.gpu);
    const before = instrumentation?.calls.createCommandEncoder ?? 0;
    let written: Target | undefined;
    frame(gpu, (current) => {
      foam.encode(current, 0.1);
      written = foam.texture;
    });
    expect(instrumentation?.calls.createCommandEncoder).toBe(before + 1);
    expect(spies.frame).not.toHaveBeenCalled();
    expect(written).toBe(foam.texture);
    foam.dispose();
  });
});

describe('jacobianFoamLaceUniform', () => {
  it('defaults to the look of the realistic-ocean example: wind 18 degrees from +x, 0.8 m cells, stretch 1.8, softness 0.09', () => {
    const value = jacobianFoamLaceUniform();
    expect(value.windDirection[0]).toBeCloseTo(Math.cos(Math.PI / 10), 12);
    expect(value.windDirection[1]).toBeCloseTo(Math.sin(Math.PI / 10), 12);
    expect({ ...value, windDirection: undefined }).toEqual({
      windDirection: undefined,
      cellSize: 0.8,
      stretch: 1.8,
      softness: 0.09,
      _pad0: 0,
      _pad1: 0,
      _pad2: 0,
    });
  });

  it('has exactly the fields of the WGSL struct, in its order, and a unit wind', () => {
    // The WGSL: windDirection vec2f, cellSize, stretch, softness, three pads (32 bytes).
    expect(Object.keys(jacobianFoamLaceUniform())).toEqual(['windDirection', 'cellSize', 'stretch', 'softness', '_pad0', '_pad1', '_pad2']);
    expect(Math.hypot(...jacobianFoamLaceUniform().windDirection)).toBeCloseTo(1, 12);
  });

  it('normalises the wind and keeps its heading', () => {
    expect(jacobianFoamLaceUniform({ windDirection: [3, 4] }).windDirection).toEqual([0.6, 0.8]);
    expect(jacobianFoamLaceUniform({ windDirection: [0, -250] }).windDirection).toEqual([0, -1]);
    expect(jacobianFoamLaceUniform({ windDirection: [-1e-200, 0] }).windDirection).toEqual([-1, 0]);
    const unit: [number, number] = [Math.cos(Math.PI / 10), Math.sin(Math.PI / 10)];
    const again = jacobianFoamLaceUniform({ windDirection: unit }).windDirection;
    // An example that passes its own unit wind through this must not move it by more than float32 rounding.
    expect(Math.fround(again[0])).toBe(Math.fround(unit[0]));
    expect(Math.fround(again[1])).toBe(Math.fround(unit[1]));
  });

  it('takes every option, and each one alone changes only its own field', () => {
    const base = jacobianFoamLaceUniform();
    expect(jacobianFoamLaceUniform({ cellSize: 2 })).toEqual({ ...base, cellSize: 2 });
    expect(jacobianFoamLaceUniform({ stretch: 3 })).toEqual({ ...base, stretch: 3 });
    expect(jacobianFoamLaceUniform({ stretch: 1 })).toEqual({ ...base, stretch: 1 });
    expect(jacobianFoamLaceUniform({ softness: 0.5 })).toEqual({ ...base, softness: 0.5 });
    expect(jacobianFoamLaceUniform({ cellSize: 2, stretch: 3, softness: 0.5, windDirection: [0, 2] })).toEqual({
      windDirection: [0, 1],
      cellSize: 2,
      stretch: 3,
      softness: 0.5,
      _pad0: 0,
      _pad1: 0,
      _pad2: 0,
    });
  });

  it('does not change or keep the array it was given, and returns a new value each time', () => {
    const wind: [number, number] = [3, 4];
    const a = jacobianFoamLaceUniform({ windDirection: wind });
    expect(wind).toEqual([3, 4]);
    a.windDirection[0] = 9;
    expect(jacobianFoamLaceUniform({ windDirection: wind }).windDirection).toEqual([0.6, 0.8]);
    expect(jacobianFoamLaceUniform().windDirection).not.toBe(jacobianFoamLaceUniform().windDirection);
  });

  it('throws a RangeError that starts with "jacobian-foam:" and names the option, for each wrong value', () => {
    const wrong: [Partial<Record<'windDirection' | 'cellSize' | 'stretch' | 'softness', unknown>>, RegExp][] = [
      [{ windDirection: [0, 0] }, /windDirection/],
      [{ windDirection: [-0, 0] }, /windDirection/],
      [{ windDirection: [Number.NaN, 1] }, /windDirection/],
      [{ windDirection: [1, Number.POSITIVE_INFINITY] }, /windDirection/],
      [{ windDirection: [1] }, /windDirection/],
      [{ windDirection: [1, 0, 0] }, /windDirection/],
      [{ windDirection: null }, /windDirection/],
      [{ windDirection: ['1', 0] }, /windDirection/],
      [{ cellSize: 0 }, /cellSize/],
      [{ cellSize: -1 }, /cellSize/],
      [{ cellSize: Number.NaN }, /cellSize/],
      [{ cellSize: Number.POSITIVE_INFINITY }, /cellSize/],
      [{ cellSize: '1' }, /cellSize/],
      [{ stretch: 0.999 }, /stretch/],
      [{ stretch: 0 }, /stretch/],
      [{ stretch: Number.NaN }, /stretch/],
      [{ stretch: Number.POSITIVE_INFINITY }, /stretch/],
      [{ softness: 0 }, /softness/],
      [{ softness: -0.1 }, /softness/],
      [{ softness: Number.NaN }, /softness/],
      [{ softness: Number.POSITIVE_INFINITY }, /softness/],
    ];
    for (const [options, name] of wrong) {
      const call = () => jacobianFoamLaceUniform(options as never);
      expect(call, JSON.stringify(options)).toThrow(RangeError);
      expect(call, JSON.stringify(options)).toThrow(/^jacobian-foam: /);
      expect(call, JSON.stringify(options)).toThrow(name);
    }
  });

  it('accepts the edges: stretch exactly 1, a tiny positive cellSize and softness, a very small non-zero wind', () => {
    expect(() => jacobianFoamLaceUniform({ stretch: 1, cellSize: Number.MIN_VALUE, softness: Number.MIN_VALUE })).not.toThrow();
    expect(jacobianFoamLaceUniform({ windDirection: [1e-300, 1e-300] }).windDirection[0]).toBeCloseTo(Math.SQRT1_2, 12);
  });
});
