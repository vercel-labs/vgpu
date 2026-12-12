import { compute, effect, sampler, target, texture, type Frame, type Gpu, type Target } from 'vgpu';
import { skyViewLutUniform, type SkyViewLut } from '../sky-view-lut/sky-view-lut';
import type { RaymarchedCloudLayerCamera } from '../raymarched-cloud-layer/raymarched-cloud-layer';
import shape from '../raymarched-cloud-layer/passes/shape-noise.wgsl';
import detail from '../raymarched-cloud-layer/passes/detail-noise.wgsl';
import weather from '../raymarched-cloud-layer/passes/weather-map.wgsl';
import curl from '../raymarched-cloud-layer/passes/curl-noise.wgsl';
import march from './passes/march.wgsl';
import smooth from './passes/smooth.wgsl';

type Size = readonly [number, number];
export interface AdaptiveCloudLayerOptions {
  sky: SkyViewLut;
  size: Size;
  renderScale?: 2 | 4;
  coverage?: number;
}
export interface AdaptiveCloudLayer {
  readonly view: Target;
  readonly reflection: Target;
  readonly sampler: GPUSampler;
  readonly reflectionSampler: GPUSampler;
  encode(frame: Frame, values: { time: number; camera: RaymarchedCloudLayerCamera }): void;
  set(values: { coverage: number }): void;
  resize(size: Size, renderScale?: 2 | 4): void;
  dispose(): void;
}

function fraction(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw RangeError('coverage must be in [0,1]');
  return value;
}

export async function createAdaptiveCloudLayer(gpu: Gpu, options: AdaptiveCloudLayerOptions): Promise<AdaptiveCloudLayer> {
  const { sky } = options;
  skyViewLutUniform(sky);
  let coverage = fraction(options.coverage ?? 0.6);
  let divisor = options.renderScale ?? 4;
  function dimensions(size: Size, scale: number): Size {
    if (scale !== 2 && scale !== 4) throw RangeError('renderScale must be 2 or 4');
    if (size.length !== 2 || !size.every(n => Number.isInteger(n) && n >= 1 && n <= gpu.device.limits.maxTextureDimension2D)) throw RangeError('Invalid size');
    return [Math.ceil(size[0]/scale), Math.ceil(size[1]/scale)];
  }
  const size = dimensions(options.size, divisor);
  const cleanup: (() => void)[] = [];
  let disposed = false;
  function live() { if (disposed) throw Error('adaptive-cloud-layer disposed'); }
  function dispose() {
    disposed = true;
    while (cleanup.length) cleanup.pop()!();
  }
  function image(size: Size) { return target(gpu, { format: 'rgba16float', size }); }
  function release(t: Target) { (t as Target & { destroy(): void }).destroy(); }
  const linear = { minFilter: 'linear', magFilter: 'linear' } as const;
  const tiled = sampler(gpu, { ...linear, addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  const reflectionSampler = sampler(gpu, { ...linear, addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });
  const viewSampler = sampler(gpu, { ...linear, addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  try {
    let view = image(size);
    cleanup.push(() => release(view));
    const samples = image(size);
    cleanup.push(() => release(samples));
    const reflection = image([192, 48]);
    cleanup.push(() => release(reflection));
    function bake(key: string, shader: typeof shape, side: number, volume: boolean) {
      const spec = { format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] } as const;
      const noise = volume
        ? texture(gpu, { ...spec, usage: [...spec.usage], kind: '3d', size: [side,side,side] })
        : texture(gpu, { ...spec, usage: [...spec.usage], kind: '2d', size: [side,side] });
      cleanup.push(() => noise.destroy());
      const kernel = compute(gpu, shader, { set: { [key]: noise } });
      cleanup.push(() => kernel.dispose());
      const groups = side / (volume ? 4 : 8);
      return { noise, kernel, key, groups, layers: volume ? groups : 1 };
    }
    const fields = [bake('shapeNoise',shape,128,true), bake('detailNoise',detail,32,true),
      bake('weatherMap',weather,1024,false), bake('curlNoise',curl,128,false)];
    function pass() {
      const draw = effect(gpu, march, { set: {
        ...Object.fromEntries(fields.map(f => [f.key, f.noise])), tiled, skySampler: sky.sampler,
        transmittance: sky.transmittance, skyView: sky.skyView,
      } });
      cleanup.push(() => draw.dispose());
      return draw;
    }
    const screen = pass(), chart = pass();
    const filter = effect(gpu, smooth, { set: { samples, linear: viewSampler } });
    cleanup.push(() => filter.dispose());
    await Promise.all([...fields.map(f => f.kernel.compile()), screen.compile(samples), filter.compile(view), chart.compile(reflection)]);
    let chartKey: string | undefined;
    let baked = false;
    const encoded = new WeakSet<Frame>();
    return {
      get view() { live(); return view; }, reflection, reflectionSampler, sampler: viewSampler, dispose,
      set(values) { live(); coverage = fraction(values.coverage); },
      resize(output, scale = divisor) {
        live();
        const next = dimensions(output, scale);
        if (next.some((n,i) => n !== view.size[i])) {
          const previous = view;
          const replacement = image(next);
          try { samples.resize(next); } catch (error) { release(replacement); throw error; }
          view = replacement;
          release(previous);
        }
        divisor = scale;
      },
      encode(frame, { time, camera }) {
        live();
        if (encoded.has(frame)) throw Error('encode twice in one frame');
        if (!Number.isFinite(time) || !Number.isFinite(Math.fround(time))) throw RangeError('Invalid time');
        for (const key of ['position','rayForward','rayRight','rayUp'] as const) {
          const v = camera[key];
          if (v.length !== 3 || !v.every(n => Number.isFinite(n) && Number.isFinite(Math.fround(n))) || (key !== 'position' && !Math.hypot(...v))) throw RangeError(`Invalid camera.${key}`);
        }
        const { rayForward: forward, rayRight: right, rayUp: up, position: [x,y,z] } = camera;
        const determinant = forward[0] * (right[1]*up[2] - right[2]*up[1])
          + forward[1] * (right[2]*up[0] - right[0]*up[2])
          + forward[2] * (right[0]*up[1] - right[1]*up[0]);
        if (Math.abs(determinant) < 1e-8) throw RangeError('Degenerate camera.rayForward/rayRight/rayUp');
        const params = skyViewLutUniform(sky);
        const eye = [0, params.groundRadius + Math.max(1,y)/1000, 0];
        const layer = { bottom: 1.6, top: 4.2, coverage, density: 1, shapeScale: 7, detailScale: 1.1,
          weatherScale: 80, wind: 0.03*time, detailStrength: 1, groundRadius: params.groundRadius,
          curlStrength: 0.25, detailLodDistance: 8, typeBias: 0, seed: 0, offsetX: x/1000, offsetZ: z/1000 };
        encoded.add(frame);
        if (!baked) {
          for (const f of fields) frame.computePass({ label: f.key }, p => p.dispatch(f.kernel, f.groups, f.groups, f.layers));
          baked = true;
        }
        const ray = { eye, forward, right, up };
        screen.set({ sky: params, layer, view: { ...ray, chart: 0, size: view.size } });
        frame.pass({ target: samples }, screen);
        frame.pass({ target: view }, filter);

        // The chart is indexed in world directions. It never depends on the camera basis.
        // Quantize its wind to 15 m bins, including the value used to draw it, so seeking
        // to the same time from either side of a boundary yields identical texels.
        const wind = Math.round(time * 2) * 0.015;
        const key = JSON.stringify([params, x, eye[1], z, coverage, wind]);
        if (key !== chartKey) {
          chart.set({ sky: params, layer: { ...layer, wind }, view: { ...ray, chart: 1, size: reflection.size } });
          frame.pass({ target: reflection }, chart);
          chartKey = key;
        }
      },
    };
  } catch (error) { dispose(); throw error; }
}
