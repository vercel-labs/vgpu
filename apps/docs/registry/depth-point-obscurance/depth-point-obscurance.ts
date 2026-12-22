import { effect, target, type Effect, type Frame, type Gpu, type Target, type Texture, type Timer } from 'vgpu';
import { depthPointObscuranceUniform, type DepthPointObscuranceOptions } from './reference';
import estimate from './passes/estimate.wgsl';
import blur from './passes/blur.wgsl';
export * from './reference';

type Size = readonly [number, number];
type Uniform = ReturnType<typeof depthPointObscuranceUniform>;

export interface DepthPointObscurance {
  /** Red: visibility in [0, 1]. Green: the depth it was computed for, zero for sky. */
  readonly visibility: Target;
  set(input: Partial<DepthPointObscuranceOptions>): void;
  resize(size: Size): void;
  encode(frame: Frame, depth: Texture, timer?: Timer): void;
  dispose(): void;
}

const STAGES = ['estimate', 'horizontal', 'vertical'] as const;

function allocate(gpu: Gpu, dimensions: Size) {
  const size: Size = [dimensions[0], dimensions[1]];
  if (size.some((x) => x > gpu.device.limits.maxTextureDimension2D)) throw new RangeError('size exceeds device limit');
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
  try {
    for (const stage of STAGES) {
      targets.push(target(gpu, { size, format: 'rg32float' }));
      effects.push(effect(gpu, stage === 'estimate' ? estimate : blur, { label: `depth-point-obscurance-${stage}` }));
    }
    const [raw, horizontal, visibility] = targets as [Target, Target, Target];
    return {
      size,
      visibility,
      dispose,
      encode(frame: Frame, depth: Texture, uniform: Uniform, timer?: Timer) {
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
        effects[0]!.set({ settings, depths: depth });
        effects[1]!.set({ image: raw, settings: { axis: [1, 0], edge } });
        effects[2]!.set({ image: horizontal, settings: { axis: [0, 1], edge } });
        STAGES.forEach((stage, i) =>
          frame.pass({ target: targets[i]!, timer: timer?.span(`depth-point-obscurance-${stage}`) }, (pass) =>
            pass.draw(effects[i]!),
          ),
        );
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Ambient obscurance from a linear depth image: three full-resolution passes, no reduced copies. */
export function createDepthPointObscurance(
  gpu: Gpu,
  options: Partial<DepthPointObscuranceOptions> & { size: Size },
): DepthPointObscurance {
  const { size, ...initial } = options;
  let current = initial;
  let uniform = depthPointObscuranceUniform(size, current);
  let state = allocate(gpu, size);
  let disposed = false;
  function live() {
    if (disposed) throw new Error('depth point obscurance disposed');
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
      uniform = depthPointObscuranceUniform(state.size, next);
      current = next;
    },
    resize(next) {
      live();
      const settings = depthPointObscuranceUniform(next, current);
      if (next[0] === state.size[0] && next[1] === state.size[1]) return;
      const replacement = allocate(gpu, next);
      state.dispose();
      state = replacement;
      uniform = settings;
    },
    encode(frame, depth, timer) {
      live();
      state.encode(frame, depth, uniform, timer);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state.dispose();
    },
  };
}
