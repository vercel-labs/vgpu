import { effect, sampler, target, type Frame, type Gpu, type Target } from 'vgpu';
import classify from './passes/tiles.wgsl';
import coc from './passes/coc.wgsl';
import gather from './passes/gather.wgsl';
import composite from './passes/composite.wgsl';

type Size = readonly [number, number];
export interface BokehGatherDofOptions {
  size: Size;
  /** Metres along the optical axis. */
  focusDistance?: number;
  /** F-number. */
  aperture?: number;
  /** Millimetres. */
  focalLength?: number;
  sensorWidth?: number;
  maxRadius?: number;
  blades?: number;
}
type Settings = Omit<BokehGatherDofOptions, 'size'>;
export interface BokehGatherDof {
  encode(frame: Frame, color: Target, depth: Target, output: Target): void;
  set(values: Settings): void;
  resize(size: Size): void;
  dispose(): void;
}

function lens(options: BokehGatherDofOptions) {
  const { size, focusDistance = 2, focalLength = 50, sensorWidth = 36, aperture = 2.8, maxRadius = 16, blades = 0 } = options;
  if (size.length !== 2 || !size.every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid size');
  for (const [name, value] of Object.entries({ focusDistance, focalLength, sensorWidth, aperture, maxRadius })) {
    if (!Number.isFinite(value) || !(Math.fround(value) > 0) || !Number.isFinite(Math.fround(value))) throw Error(`Invalid ${name}`);
  }
  if (focusDistance * 1000 <= focalLength) throw Error('focusDistance must exceed focalLength');
  if (maxRadius < 1 || maxRadius > 16) throw Error('maxRadius outside [1,16]');
  if (blades !== 0 && (!Number.isInteger(blades) || blades < 3 || blades > 12)) throw Error('Invalid blades');
  const scale = size[0] * focalLength ** 2 / (2 * sensorWidth * aperture * (focusDistance * 1000 - focalLength));
  if (!(Math.fround(scale) > 0) || !Number.isFinite(Math.fround(scale))) throw Error('Unrepresentable focalLength/aperture scale');
  const area = blades ? blades * Math.sin(2 * Math.PI / blades) / 2 : Math.PI;
  return { optics: { focus: focusDistance, scale, limit: maxRadius }, field: { blades, area, reach: Math.ceil(maxRadius / 2) } };
}

/** Pixel factor for the binding-free WGSL circle-of-confusion function. */
export function bokehGatherDofScale(options: BokehGatherDofOptions): number {
  return lens(options).optics.scale;
}

export function bokehGatherDofCoc(depth: number, options: BokehGatherDofOptions): number {
  if (!Number.isFinite(depth) || depth <= 0) throw Error('Invalid depth');
  const { scale, focus, limit } = lens(options).optics;
  return Math.max(-limit, Math.min(limit, scale * (1 - focus / depth)));
}

function build(gpu: Gpu, size: Size) {
  const release: (() => void)[] = [];
  const dispose = () => { while (release.length) release.pop()!(); };
  function image(dimensions: Size) {
    const t = target(gpu, { size: dimensions, format: 'rgba16float' });
    release.push(() => (t as Target & { destroy(): void }).destroy());
    return t;
  }
  function pass(shader: typeof coc) {
    const e = effect(gpu, shader);
    release.push(() => e.dispose());
    return e;
  }
  try {
    const half: Size = [Math.ceil(size[0] / 2), Math.ceil(size[1] / 2)];
    const packedLens = image(size), foreground = image(half), background = image(half);
    const tiles = image([Math.ceil(size[0]/8), Math.ceil(size[1]/8)]);
    const bounds = pass(classify);
    const pack = pass(coc), near = pass(gather), far = pass(gather), combine = pass(composite);
    const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    bounds.set({ packedLens, samp });
    combine.set({ packedLens, foreground, background, samp });
    return { dispose, samp, tiles, bounds, packedLens, foreground, background, pack, near, far, combine };
  } catch (error) { dispose(); throw error; }
}

export function createBokehGatherDof(gpu: Gpu, options: BokehGatherDofOptions): BokehGatherDof {
  let config: BokehGatherDofOptions = { ...options, size: [...options.size] };
  let params = lens(config);
  let resources = build(gpu, config.size);
  let disposed = false;
  function live() { if (disposed) throw Error('bokeh-gather-dof disposed'); }
  return {
    set(values) {
      live();
      const next = { ...config, ...values, size: config.size };
      params = lens(next);
      config = next;
    },
    resize(size) {
      live();
      const next: BokehGatherDofOptions = { ...config, size: [...size] };
      const updated = lens(next);
      if (size.every((n, i) => n === config.size[i])) return;
      const replacement = build(gpu, next.size);
      resources.dispose();
      resources = replacement;
      config = next;
      params = updated;
    },
    encode(frame, color, depth, output) {
      live();
      if (color === depth || color === output || depth === output) throw Error('color, depth and output must be distinct');
      for (const [key, t] of Object.entries({ color, depth, output })) {
        const valid = t.format === 'rgba16float' || (key === 'depth' && t.format === 'r16float');
        if (!valid || config.size.some((n,i) => n !== t.size[i])) throw Error(`Invalid ${key} format or size`);
      }
      const { pack, samp, tiles, bounds, packedLens, foreground, background, near, far, combine } = resources;
      pack.set({ color, depth, lens: params.optics });
      near.set({ packedLens, tiles, samp, field: { ...params.field, sign: -1 } });
      far.set({ packedLens, tiles, samp, field: { ...params.field, sign: 1 } });
      frame.pass(packedLens, pack);
      frame.pass(tiles, bounds);
      frame.pass(foreground, near);
      frame.pass(background, far);
      frame.pass(output, combine);
    },
    dispose() { disposed = true; resources.dispose(); },
  };
}
