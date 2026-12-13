import { effect, target, type Frame, type Effect, type Gpu, type Target, type Texture, type Timer } from 'vgpu';
import { scalableAmbientUniform, type ScalableAmbientOptions } from './reference';
import reduce from './passes/reduce.wgsl';
import estimate from './passes/estimate.wgsl';
import prefilter from './passes/prefilter.wgsl';
import blur from './passes/blur.wgsl';
export * from './reference';

type Size = readonly [number, number];
export interface ScalableAmbientObscurance {
  readonly visibility: Target;
  set(input: Partial<ScalableAmbientOptions>): void;
  resize(size: Size): void;
  encode(frame: Frame, depth: Texture, timer?: Timer): void;
  dispose(): void;
}

function allocate(gpu: Gpu, dimensions: Size) {
  const size: Size = [...dimensions];
  if (size.some((x) => x > gpu.device.limits.maxTextureDimension2D))
    throw new RangeError('size exceeds device limit');
  const targets: Target[] = [];
  const effects: Effect[] = [];
  function dispose() {
    for (const e of effects) e.dispose();
    for (const t of targets) {
      const owned = t as Target & { destroy?: () => void };
      if (owned.destroy) owned.destroy();
      else t.color.destroy();
    }
  }
  function image(divisor: number) {
    const t = target(gpu, {
      size: [Math.ceil(size[0] / divisor), Math.ceil(size[1] / divisor)],
      format: divisor === 1 ? 'rg32float' : 'r32float',
    });
    targets.push(t);
    return t;
  }
  const names = ['half', 'quarter', 'eighth', 'estimate', 'quad', 'horizontal', 'vertical'];
  try {
    const halfDepth = image(2),
      quarterDepth = image(4),
      eighthDepth = image(8),
      raw = image(1),
      quad = image(1),
      horizontal = image(1),
      visibility = image(1);
    for (const shader of [reduce, reduce, reduce, estimate, prefilter, blur, blur])
      effects.push(effect(gpu, shader, { label: `sao-${names[effects.length]}` }));
    effects[1]!.set({ source: halfDepth });
    effects[2]!.set({ source: quarterDepth });
    return {
      size,
      visibility,
      dispose,
      encode(frame: Frame, depth: Texture, uniform: ReturnType<typeof scalableAmbientUniform>, timer?: Timer) {
        if (
          depth.kind !== '2d' ||
          depth.size[0] !== size[0] ||
          depth.size[1] !== size[1] ||
          depth.sampleCount !== 1 ||
          !depth.usage.includes('texture_binding') ||
          !/^(r|rg|rgba)(16|32)float$/.test(depth.format) ||
          targets.some((t) => t.color === depth)
        )
          throw new RangeError('depth must be a matching single-sample float colour texture');
        const { edge, ...settings } = uniform;
        effects[0]!.set({ source: depth });
        effects[3]!.set({ settings, depths: depth, halfDepth, quarterDepth, eighthDepth });
        effects[4]!.set({ image: raw, edge });
        effects[5]!.set({ image: quad, settings: { axis: [1, 0], edge } });
        effects[6]!.set({ image: horizontal, settings: { axis: [0, 1], edge } });
        effects.forEach((e, i) =>
          frame.pass({ target: targets[i]!, timer: timer?.span(`sao-${names[i]}`) }, (pass) => pass.draw(e)),
        );
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
export function createScalableAmbientObscurance(
  gpu: Gpu,
  options: Partial<ScalableAmbientOptions> & { size: Size },
): ScalableAmbientObscurance {
  const { size, ...initial } = options;
  let current = initial;
  let uniform = scalableAmbientUniform(size, current);
  let state = allocate(gpu, size);
  let disposed = false;
  function live() {
    if (disposed) throw new Error('ambient obscurance disposed');
  }
  return {
    get visibility() {
      live();
      return state.visibility;
    },
    set(input) {
      live();
      const next = { ...current, ...input };
      if (input.focal !== undefined && input.fovY === undefined) delete next.fovY;
      if (input.fovY !== undefined && input.focal === undefined) delete next.focal;
      uniform = scalableAmbientUniform(state.size, next);
      current = next;
    },
    resize(size) {
      live();
      const next = scalableAmbientUniform(size, current);
      if (size[0] === state.size[0] && size[1] === state.size[1]) return;
      const replacement = allocate(gpu, size);
      state.dispose();
      state = replacement;
      uniform = next;
    },
    encode(frame, depth, timer) {
      live();
      state.encode(frame, depth, uniform, timer);
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        state.dispose();
      }
    },
  };
}
