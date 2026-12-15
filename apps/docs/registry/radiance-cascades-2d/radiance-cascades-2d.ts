import { effect, sampler, target, type Effect, type Frame, type Gpu, type Target } from 'vgpu';
import { createJumpFlood } from '../jump-flood/jump-flood';
import maskShader from './passes/mask.wgsl';
import traceShader from './passes/trace.wgsl';
import mergeShader from './passes/merge.wgsl';
import averageShader from './passes/average.wgsl';
import resolveShader from './passes/resolve.wgsl';

type Size = readonly [number, number];
export interface RadianceCascades2dOptions {
  size: Size;
  spacing?: number;
  /** Emission RGB is premultiplied by fractional coverage in alpha. */
  emissionCoverage?: boolean;
}
export interface RadianceCascades2d {
  readonly light: Target;
  encode(frame: Frame, emission: Target, occlusion: Target): void;
  resize(size: Size): void;
  dispose(): void;
}

export function radianceCascades2dLevels(size: Size, spacing = 4) {
  if (size?.length !== 2 || ![size[0],size[1]].every(n => Number.isInteger(n) && n >= 1 && n <= 2048)) {
    throw new RangeError('radiance-cascades-2d: size must be two integer dimensions in [1,2048]');
  }
  if (![1,2,4,8].includes(spacing)) throw new RangeError('spacing must be 1, 2, 4 or 8');
  const levels = [];
  for (let start = 0, pitch = spacing, angles = 8; start < Math.hypot(...size); pitch *= 2, angles *= 2) {
    if (Math.ceil(size[1]/pitch)*angles > 8192) throw new RangeError('increase spacing for this size: atlas exceeds 8192 rows');
    levels.push({start, end: start + pitch, pitch, angles});
    start += pitch;
  }
  return levels;
}

export function createRadianceCascades2d(gpu: Gpu, {size, spacing = 4, emissionCoverage = false}: RadianceCascades2dOptions): RadianceCascades2d {
  const coverage = Number(emissionCoverage);
  function build(dimensions: Size) {
    const levels = radianceCascades2dLevels(dimensions, spacing);
    // Max-pool occupancy, not radiance: a one-pixel lamp must survive reduction.
    const scale = spacing >= 4 ? 2 : 1;
    const fieldSize = dimensions.map(n => Math.ceil(n/scale)) as [number,number];
    const flood = createJumpFlood(gpu, {size: fieldSize});
    const images: Target[] = [];
    const passes: Effect[] = [];
    function image(size: Size) {
      const value = target(gpu, {size, format: 'rgba16float'});
      images.push(value);
      return value;
    }
    function keep(pass: Effect) {
      passes.push(pass);
      return pass;
    }
    function dispose() {
      for (const pass of passes) pass.dispose();
      flood.dispose();
      for (const item of images) {
        const owner = item as Target & { destroy?: () => void };
        if (owner.destroy) owner.destroy();
        else item.color.destroy();
      }
    }
    try {
      const linearClamp = sampler(gpu, {minFilter: 'linear', magFilter: 'linear'});
      const mask = image(fieldSize);
      const light = image(dimensions);
      const seed = keep(effect(gpu,maskShader,{set:{pool:{scale}}}));
      // Far to near: each merge samples only the previously completed level.
      const layers = levels.reverse().map((level,i) => {
        const rows = Math.ceil(dimensions[1]/level.pitch);
        const raw = image([Math.ceil(dimensions[0]/level.pitch),rows*level.angles]);
        const trace = keep(effect(gpu,traceShader,{set: {field: flood.distance, level: {...level,rows,scale,coverage}}}));
        const result = i === 0 ? raw : image(raw.size);
        return {raw, trace, rows, result, level};
      });
      const chain = layers.map((layer,i) => {
        const parent = layers[i-1];
        const merge = parent && keep(effect(gpu,mergeShader,{set: {
          linearClamp, local: layer.raw, parent: parent.result,
          field: flood.distance,
          grid: {rows: layer.rows, parentRows: parent.rows, pitch: layer.level.pitch,
            angles: layer.level.angles, end: layer.level.end, scale},
        }}));
        return {...layer, merge};
      });
      const base = chain[chain.length-1]!;
      const meanLight = image([base.result.size[0],base.rows]);
      const average = keep(effect(gpu,averageShader,{set:{rays:base.result,base:{pitch:spacing,coverage}}}));
      const resolve = keep(effect(gpu,resolveShader,{set: {
        linearClamp, meanLight, field: flood.distance, base: {pitch: spacing, scale, coverage},
      }}));
      function check(input: Target, field: string) {
        if (input === light || input.size[0] !== light.size[0] || input.size[1] !== light.size[1] ||
            input.sampleCount !== 1 || /int|depth|stencil/.test(input.format)) {
          throw new RangeError(`${field} must be a separate float-sampleable target matching size`);
        }
      }
      return {light, dispose, encode(frame: Frame, emission: Target, occlusion: Target) {
        check(emission,'emission');
        check(occlusion,'occlusion');
        const sources = {emission, occlusion};
        seed.set(sources);
        frame.pass(mask,seed);
        flood.encode(frame,mask);
        for (const layer of chain) {
          layer.trace.set(sources);
          frame.pass(layer.raw,layer.trace);
          if (layer.merge) {
            layer.merge.set(sources);
            frame.pass(layer.result,layer.merge);
          }
        }
        average.set(sources);
        frame.pass(meanLight,average);
        resolve.set(sources);
        frame.pass(light,resolve);
      }};
    } catch (error) {
      dispose();
      throw error;
    }
  }
  let current: ReturnType<typeof build> | undefined = build(size);
  function live() {
    if (!current) throw new Error('radiance-cascades-2d: already disposed');
    return current;
  }
  return {
    get light() { return live().light; },
    encode(frame, emission, occlusion) { live().encode(frame, emission, occlusion); },
    resize(next) {
      const old = live();
      if (next?.length === 2 && next[0] === old.light.size[0] && next[1] === old.light.size[1]) return;
      current = build(next);
      old.dispose();
    },
    dispose() { current?.dispose(); current = undefined; },
  };
}
